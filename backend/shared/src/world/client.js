'use strict';

const { makeS3Json } = require('../s3json');

const REQUIRED = ['getItem', 'query', 'batchGet', 'scan', 'getS3Json'];

function need(client, method) {
  if (!client || typeof client[method] !== 'function') throw new Error(`world: the client has no ${method}()`);
  return client[method].bind(client);
}

function makeDynamoClient({ client, GetCommand, QueryCommand, BatchGetCommand, ScanCommand, maxScanItems = 20000 }) {
  const send = (cmd) => client.send(cmd);
  return {
    async getItem(table, key) {
      const out = await send(new GetCommand({ TableName: table, Key: key }));
      return out.Item || null;
    },
    async query(table, pk, skPrefix) {
      const items = [];
      let ExclusiveStartKey;
      do {
        const out = await send(new QueryCommand({
          TableName: table,
          KeyConditionExpression: skPrefix ? '#pk = :pk AND begins_with(#sk, :sk)' : '#pk = :pk',
          ExpressionAttributeNames: skPrefix ? { '#pk': 'PK', '#sk': 'SK' } : { '#pk': 'PK' },
          ExpressionAttributeValues: skPrefix ? { ':pk': pk, ':sk': skPrefix } : { ':pk': pk },
          ExclusiveStartKey,
        }));
        items.push(...(out.Items || []));
        ExclusiveStartKey = out.LastEvaluatedKey;
      } while (ExclusiveStartKey);
      return items;
    },
    async batchGet(table, keys) {
      const items = [];
      for (let i = 0; i < keys.length; i += 100) {
        let req = { [table]: { Keys: keys.slice(i, i + 100) } };
        for (let attempt = 0; attempt < 4 && req && Object.keys(req).length; attempt += 1) {
          const out = await send(new BatchGetCommand({ RequestItems: req }));
          items.push(...((out.Responses && out.Responses[table]) || []));
          req = out.UnprocessedKeys && Object.keys(out.UnprocessedKeys).length ? out.UnprocessedKeys : null;
        }
        if (req) throw new Error('world: batchGet left unprocessed keys after 4 attempts');
      }
      return items;
    },
    async scan(table, spec) {
      const cap = Math.min(spec.maxItems || maxScanItems, maxScanItems);
      const items = [];
      let ExclusiveStartKey;
      do {
        const out = await send(new ScanCommand({
          TableName: table,
          FilterExpression: spec.expression,
          ExpressionAttributeValues: spec.values,
          ...(spec.names ? { ExpressionAttributeNames: spec.names } : {}),
          ExclusiveStartKey,
        }));
        items.push(...(out.Items || []));
        ExclusiveStartKey = out.LastEvaluatedKey;
      } while (ExclusiveStartKey && items.length < cap);
      return items.slice(0, cap);
    },
  };
}

function makeS3Client({ client, GetObjectCommand, bucket }) {
  const { getJson } = makeS3Json({ client, GetObjectCommand, PutObjectCommand: null, bucket });
  return { getS3Json: getJson };
}

const makeClient = (dynamo, s3) => ({ ...dynamo, ...s3 });

module.exports = { REQUIRED, need, makeDynamoClient, makeS3Client, makeClient };
