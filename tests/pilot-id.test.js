import test from 'node:test';
import assert from 'node:assert/strict';
import {pilotName,pilotAlias} from '../src/cloud/PilotId.js';

test('pilot aliases use normalized ID and never the password',async()=>{
  const alias=await pilotAlias('푸른Pilot');
  assert.equal(alias,await pilotAlias(' 푸른ＰＩＬＯＴ '));
  assert.notEqual(alias,await pilotAlias('푸른Pilot2'));
  assert.match(alias,/^pilot-[0-9a-f]{48}@pilots\.gameyoupic-afk\.github\.io$/);
  assert.equal(pilotName(' RC_a-12 '),'rc_a-12');
});
test('only valid pilot names can enter password auth',async()=>{
  for(const id of ['a','a b','ab@example.com','/abc','a'.repeat(17),'  ']){
    assert.equal(pilotName(id),null);
    await assert.rejects(pilotAlias(id));
  }
});
