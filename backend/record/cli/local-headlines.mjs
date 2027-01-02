import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { parseArgs, isDeepStrictEqual } from 'node:util';
import { pathToFileURL } from 'node:url';
import { REGION, requireSdk } from './sdk.mjs';
import { makePublisher } from '../newsStoryRecord/src/publish.js';
import { makeS3Json } from '../newsStoryRecord/src/_shared/s3json.js';
import { localKey, validLocalStep } from '../newsStoryRecord/src/_shared/localStep.js';
import { mergeStepRuns } from '../../pipeline/newsLocalHeadlinesCheck/src/merge.js';
import { prepareHandoffs } from '../../pipeline/newsLocalHeadlinesCheck/src/prepareHandoffs.js';
import { prefilterItem } from '../../pipeline/newsLocalHeadlinesCheck/src/prefilter.js';
import { makeHandler } from '../../pipeline/newsLocalHeadlinesCheck/src/index.js';
import { buildVerifierPayload, SYSTEM_PROMPT, parseVerifierReply } from '../../pipeline/newsLocalHeadlinesCheck/src/verifier.js';
import { buildTranslatePayload, TRANSLATE_SYSTEM, parseTranslateReply, isEnglish } from '../../pipeline/newsLocalHeadlinesCheck/src/translator.js';
import { chat } from '../../pipeline/newsLocalHeadlinesCheck/src/_shared/llm.js';

const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const save = (file, obj) => {
  fs.mkdirSync(path.dirname(file), {recursive:true});
  fs.writeFileSync(file, JSON.stringify(obj, null, 2) + '\n', {flag:'wx', mode:0o600});
};

// The same event ID can be rewritten. Bind answers to the actual request and run.
export function prepare(dir, run, storyId) {
  if (!Number.isSafeInteger(run) || run < 1) throw Error('Invalid run');
  const log = read(path.join(dir, 'run' + run, 'run_log.json'));
  const all = prepareHandoffs(dir, run, {snapshot:true});
  const expected = new Set(log.storiesWorked);
  if (all.reduce((count,h) => count + h.items.length,0) !== log.yes || !log.finishedAt || !expected.size || expected.size !== log.storiesWorked.length ||
      all.length !== expected.size || all.some(h => !expected.delete(h.story.storyId))) throw Error('Incomplete run');
  const handoffs = all.filter(h => !storyId || h.story.storyId === storyId);
  if (!handoffs.length) throw Error('Story missing from run');
  const requests = [];
  for (const h of handoffs) {
    localKey(h.story);
    for (const entry of h.items) {
      if (!prefilterItem(entry).pass) continue;
      const verify = buildVerifierPayload(h.story, h.internationalSources, entry);
      const translate = isEnglish(entry.item.language) ? null : buildTranslatePayload(entry.item);
      const id = digest([run, h.runAt, h.story, entry.item, SYSTEM_PROMPT, TRANSLATE_SYSTEM, verify]);
      requests.push({id, verify, translate});
    }
  }
  return {handoffs, requests};
}

export async function review(requests, verifyModel, translateModel, call = chat) {
  if (!verifyModel || !translateModel) throw Error('Specify both model names');
  const answers = [];
  for (const {id,verify,translate} of requests) {
    const ask = async (step, model, system, payload, maxTokens) => {
      const res = await call({step, model, system, user:JSON.stringify(payload), json:true, maxTokens});
      if (res.finishReason === 'length') throw Error('Truncated answer for ' + id);
      return res.content;
    };
    const {valid,label,evidence} = parseVerifierReply(await ask('local_verify',verifyModel,SYSTEM_PROMPT,verify,300));
    if (!valid) throw Error('Invalid decision for ' + id);
    const answer = {id,label,evidence};
    if (translate && ['same_step','related_reaction'].includes(label)) {
      answer.translation = parseTranslateReply(await ask('local_translate',translateModel,TRANSLATE_SYSTEM,translate,250));
      if (!answer.translation) throw Error('Invalid translation for ' + id);
    }
    answers.push(answer);
  }
  return {verifyModel,translateModel,answers};
}

export async function stage({handoffs, requests}, response) {
  const answers = new Map(response.answers.map(a => [a.id,a]));
  if (!response.verifyModel || !response.translateModel || answers.size !== response.answers.length ||
      answers.size !== requests.length) throw Error('Incomplete or duplicate review');
  const audit = [];
  const data = new Map();
  const memory = {
    getJson: async key => data.get(key) ?? null,
    putLatest: async (key,obj) => data.set(key,obj),
    appendLines: async (_,lines) => audit.push(...lines),
  };
  let index = 0;
  const replay = async ({step,user}) => {
    const verifying = step === 'local_verify';
    const request = requests[verifying ? index++ : index-1];
    const answer = answers.get(request?.id);
    if (!answer || !isDeepStrictEqual(JSON.parse(user), verifying ? request.verify : request.translate)) {
      throw Error('Stale or mismatched review');
    }
    const content = JSON.stringify(answer);
    if (verifying ? !parseVerifierReply(content).valid :
        (!parseTranslateReply(content) || answer.translation.trim() === request.translate.headline.trim())) {
      throw Error('Invalid review for ' + request.id);
    }
    return {content,finishReason:'stop'};
  };
  await makeHandler({s3json:memory,chat:replay,prefix:'record/'})({handoffs,dryRun:false});
  const pairs = await makePublisher({s3json:memory}).readLocalInbox('record/');
  if (index !== requests.length || pairs.length !== handoffs.length) throw Error('Incomplete publication');
  return {pairs,audit};
}

function checkBaseline(pairs, previous) {
  if (pairs.length !== 1) throw Error('Revision requires a single step');
  const [[name,view]] = pairs;
  if (!validLocalStep(previous, name.slice(6)) || previous.story.title !== view.story.title ||
      previous.story.time !== view.story.time || !(Date.parse(previous.runAt) < Date.parse(view.runAt))) {
    throw Error('Invalid baseline or changed step');
  }
}

export function revise({pairs,audit}, previous) {
  checkBaseline(pairs, previous);
  const [[name,view]] = pairs;
  // A newer rejection must also supersede an earlier acceptance.
  const reviewed = new Set(audit.map(a => a.itemId));
  const items = previous.items.filter(x => !reviewed.has(x.item.itemId));
  const merged = mergeStepRuns({...previous, items}, view);
  if (!validLocalStep(merged, name.slice(6))) throw Error('Invalid revision');
  return [[name,merged]];
}

export async function publish(pairs, store, { write = false, previous = null } = {}) {
  if (previous) checkBaseline(pairs, previous);
  const pending = [];
  for (const [name,view] of pairs) {
    if (name !== 'local/' + localKey(view.story) || !validLocalStep(view, name.slice(6))) throw Error('Invalid view');
    const story = await store.getJson('record/views/stories/' + view.story.storyId + '.json');
    const entry = story?.entries?.find(e => e.eventId === view.story.eventId);
    if (story?.threadId !== view.story.storyId || !entry || entry.title !== view.story.title ||
        Date.parse(entry.at) !== Date.parse(view.story.time)) throw Error('Missing or changed step: ' + name);
    const key = 'record/views/' + name;
    const {obj:prior,etag} = previous ? await store.getJsonEtag(key) : {obj:await store.getJson(key)};
    if (isDeepStrictEqual(prior, view)) continue;
    if (previous ? (!etag || !isDeepStrictEqual(prior,previous)) : prior !== null) {
      throw Error('Existing publication differs: ' + name);
    }
    pending.push([key,view,etag]);
  }
  if (!write) return pending.length;
  for (const [key,view,etag] of pending) {
    const written = etag ? await store.putJsonIf(key,view,etag) : await store.putOnce(key,view);
    if (!written) throw Error('Concurrent publication: ' + key);
    if (!isDeepStrictEqual(await store.getJson(key),view)) throw Error('Readback failed: ' + key);
  }
  return pending.length;
}

async function main() {
  const {positionals:[action,dir,n,out],values} = parseArgs({allowPositionals:true,options:{
    story:{type:'string'}, answers:{type:'string'}, verify:{type:'string'}, translate:{type:'string'},
    previous:{type:'string'}, bucket:{type:'string'}, 'publish-reviewed':{type:'boolean'},
  }});
  if (!dir || !out || !/^[1-9]\d*$/.test(n) || !['prepare','review','stage','preflight','publish'].includes(action)) {
    throw Error('Expected prepare|review|stage|preflight|publish TRIAL RUN OUTPUT [--story ID]');
  }
  if (values.previous !== undefined && (!values.story || !['stage','preflight','publish'].includes(action))) {
    throw Error('Use --previous FILE with --story for stage, preflight or publish');
  }
  const batch = prepare(dir,Number(n),values.story);
  if (action === 'prepare') return save(out,{verifySystem:SYSTEM_PROMPT,translateSystem:TRANSLATE_SYSTEM,requests:batch.requests});
  if (action === 'review') {
    if (fs.existsSync(out)) throw Error('Answer file exists');
    return save(out,await review(batch.requests,values.verify,values.translate));
  }
  if (!values.answers) throw Error('Supply --answers FILE');
  const response = read(values.answers);
  const result = await stage(batch,response);
  const {audit} = result;
  const previous = values.previous === undefined ? null : read(values.previous);
  const pairs = values.previous === undefined ? result.pairs : revise(result,previous);
  if (action === 'stage') {
    if (fs.existsSync(out)) throw Error('Choose a new staging directory');
    for (const [name,view] of pairs) save(path.join(out,'public/data/record/views',name),view);
    save(path.join(out,'private/audit.json'),{run:Number(n),verifyModel:response.verifyModel,translateModel:response.translateModel,audit});
    console.log(pairs.length,'steps,',audit.length,'decisions,',pairs.reduce((n,[,v])=>n+v.items.length,0),'shown');
    return;
  }
  const write = action === 'publish';
  if (!values.bucket || (write && !values['publish-reviewed'])) throw Error('Publication requires --bucket and --publish-reviewed');
  for (const [name,view] of pairs) {
    if (!isDeepStrictEqual(read(path.join(out,'public/data/record/views',name)),view)) throw Error('Staged view changed');
  }
  const sdk = requireSdk('@aws-sdk/client-s3');
  const store = makeS3Json({...sdk,client:new sdk.S3Client({region:REGION}),bucket:values.bucket});
  console.log(await publish(pairs,store,{write,previous}),write ? 'new views published' : 'new views ready, no writes');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(e => { console.error(e.message); process.exitCode = 1; });
}
