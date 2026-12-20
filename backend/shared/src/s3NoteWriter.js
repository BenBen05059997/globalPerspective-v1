'use strict';

const notes = require('./notes');
const {makeS3Json} = require('./s3json');

const DEFAULT_WORLD_BUCKET = 'globalperspective-world-280362093938';

function s3NoteWriter(prefix) {
  const {S3Client, GetObjectCommand, PutObjectCommand} = require('@aws-sdk/client-s3');
  const client = new S3Client({region: process.env.AWS_REGION || 'ap-northeast-1'});
  const bucket = process.env.WORLD_BUCKET || DEFAULT_WORLD_BUCKET;
  return notes.makeNoteWriter({s3json: makeS3Json({client, GetObjectCommand, PutObjectCommand, bucket}), prefix});
}

module.exports = {s3NoteWriter, DEFAULT_WORLD_BUCKET};
