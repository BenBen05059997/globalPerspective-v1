import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { prepare, review, stage, publish, revise } from './local-headlines.mjs';
import { fakeS3 } from '../newsStoryRecord/test/fake-s3.js';

function sample(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'local-review-'));
  t.after(() => fs.rmSync(dir,{recursive:true,force:true}));
  const root = path.join(dir,'run1');
  fs.mkdirSync(path.join(root,'collect'),{recursive:true});
  const save = (file,obj) => fs.writeFileSync(path.join(root,file), JSON.stringify(obj));
  const runAt = '2026-12-30T15:00:00Z';
  const story = {storyId:'story',eventId:'step',title:'Talks possible',time:runAt};
  const outlets = [{outlet:'Press',country:'ESP',state:'matched'}];
  const items = ['Tal vez haya diálogos','Otra noticia'].map((headline,i) => ({
    item:{itemId:String(i),country:'ESP',outlet:'Press',language:'es',headline,
      link:'https://example.org/' + i,textUnder:'PRIVATE'},
    decision:{pairId:'story:step:' + i,decision:'yes'},
  }));
  const config = {model:'test',instruction:'I5',cut:0.7};
  const write = () => save('handoff.story.json',{runAt,story,items:[],outlets,...config});
  write();
  save('run_log.json',{finishedAt:runAt,yes:2,storiesWorked:['story']});
  const lines = (file,rows) => fs.writeFileSync(path.join(root,file),rows.map(row=>JSON.stringify(row)).join('\n'));
  lines('decisions.jsonl',items.map(({item,decision})=>({...config,...decision,storyId:'story',eventId:'step',itemId:item.itemId,probability:0.9})));
  lines('collect/collected.jsonl',items.map(({item})=>({...item,storyIds:['story']})));
  return {batch:()=>prepare(dir,1,'story'),story,write};
}

async function answer(batch) {
  const calls = [];
  const result = await review(batch.requests,'one','two', async ({model,step,user}) => {
    calls.push([model,step]);
    const kept = JSON.parse(user).candidate?.headline.startsWith('Tal');
    return {content:JSON.stringify(step === 'local_verify' ?
      {label:kept ? 'same_step':'unclear',evidence:'Private review'} : {translation:'Talks may take place'})};
  });
  assert.deepEqual(calls,[['one','local_verify'],['two','local_translate'],['one','local_verify']]);
  return result;
}

test('bind answers to the step text, require complete translations and keep audit data private', async t => {
  const {batch,story,write} = sample(t);
  const data = batch();
  const response = await answer(data);
  const {pairs,audit} = await stage(data,response);
  assert.equal(audit.length,2);
  assert.equal(pairs[0][1].items.length,1);
  assert.equal(pairs[0][1].items[0].translation,'Talks may take place');
  assert.doesNotMatch(JSON.stringify(pairs), /private|otra noticia|evidence|textUnder/i);
  story.text = 'Changed in place';
  write();
  await assert.rejects(stage(batch(),response),/mismatch/);
  await assert.rejects(stage(data,{...response,answers:response.answers.slice(1)}),/Incomplete/);
  response.answers[0].translation = 'https://example.org';
  await assert.rejects(stage(data,response),/Invalid review/);
});

test('publication checks every dated update before writing and preserves previous views on conflict', async t => {
  const {batch,story} = sample(t);
  const b = batch();
  const {pairs} = await stage(b,await answer(b));
  const store = fakeS3();
  const current = {threadId:'story',entries:[{eventId:'step',title:story.title,at:story.time}]};
  store.put('record/views/stories/story.json',current);
  const other = structuredClone(pairs[0]);
  other[0] = 'local/story/other.json';
  other[1].story.eventId = 'other';
  await assert.rejects(publish([...pairs,other],store.s3json),/Missing or changed/);
  assert.equal(store.puts.length,0);
  assert.equal(await publish(pairs,store.s3json),1);
  assert.equal(store.puts.length,0);
  assert.equal(await publish(pairs,store.s3json,{write:true}),1);
  assert.equal(await publish(pairs,store.s3json,{write:true}),0);
  assert.deepEqual(store.puts.map(p=>p.Key),['record/views/local/story/step.json']);
  pairs[0][1].items[0].translation = 'Changed';
  await assert.rejects(publish(pairs,store.s3json),/differs/);
  assert.equal(store.puts.length,1);
});

test('reconcile one newer read against the reviewed baseline and reject concurrent writes', async t => {
  const {batch,story} = sample(t);
  const b = batch();
  const result = await stage(b,await answer(b));
  const [[name,view]] = result.pairs;
  const previous = structuredClone(view);
  assert.throws(() => revise(result,previous),/baseline/);
  previous.runAt = '2026-12-30T14:00:00Z';
  const prior = previous.items[0];
  prior.readAt = previous.runAt;
  prior.translation = 'Old wording';
  for (const itemId of ['1','2']) {
    previous.items.push({...prior,item:{...prior.item,itemId}});
  }
  const pairs = revise(result,previous);
  const merged = pairs[0][1];
  assert.deepEqual(merged.items.map(x=>x.item.itemId).sort(),['0','2']);
  assert.equal(merged.items.find(x=>x.item.itemId==='0').translation,'Talks may take place');
  assert.deepEqual(merged.earlierReads[0].itemIds,['2']);
  assert.throws(()=>revise(result,{...previous,story:{...previous.story,title:'Changed'}}),/baseline/);
  const store = fakeS3();
  const key = 'record/views/' + name;
  store.put('record/views/stories/story.json',{threadId:'story',entries:[{eventId:'step',title:story.title,at:story.time}]});
  const write = () => publish(pairs,store.s3json,{write:true,previous});
  await assert.rejects(write(),/differs/);
  store.put(key,previous);
  assert.equal(await publish(pairs,store.s3json,{previous}),1);
  assert.equal(store.puts.length,0);
  store.beforePut = () => store.put(key,{...previous,note:'Concurrent edit'});
  await assert.rejects(write(),/Concurrent/);
  assert.equal(store.json(key).note,'Concurrent edit');
  await assert.rejects(write(),/differs/);
  store.beforePut = null;
  store.put(key,previous);
  assert.equal(await write(),1);
  assert.deepEqual(store.json(key),merged);
  assert.equal(await write(),0);
});
