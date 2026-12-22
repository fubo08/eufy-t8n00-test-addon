// Created with Codex
import test from 'node:test';
import assert from 'node:assert/strict';
import {summarize} from './summary.mjs';
test('I count unique links separately from timestamps and discard private values',()=>{
  const row={device_sn:'private-device',record_id:44555,start_time:'20260818103255',storage_path:'private-video'};
  const data={history_record_info:[{payload:row},{...row,record_id:44556,device_sn:'other'}],
    person_basic_info:[{person_id:12345,name:'private-person'},{person_id:4321,name:'stranger1'}],
    event_person_list:[{record_id:44555,person_id:12345},{record_id:44556,person_id:4321}]};
  const r=summarize(data,['private-device','other'],['10:32']);
  assert.deepEqual(r.perCamera,[1,1]);
  assert.deepEqual(r.joins[0].focus,[0]);
  assert.doesNotMatch(JSON.stringify(r),/private|12345|44555|44556|4321/);
  data.history_record_info.push(row);
  assert.deepEqual(summarize(data,[],[]).joins[0].focus,[]);
});
test('refused tables produce no evidence',()=>{
  assert.deepEqual(summarize({},[],[]).joins,[]);
});
test('I exclude conflicting camera IDs and unnamed crops from the focus groups',()=>{
  const data={history_record_info:[{device_sn:'cam',record_id:99,start_time:'2026-08-18 10:32:55'}],
    record_crop_picture_info:[{device_sn:'other',record_id:99,person_id:12345},{record_id:99,person_id:-1}],
    person_basic_info:[{person_id:12345,name:'private-person'}]};
  const r=summarize(data,['cam'],['10:32']);
  assert.equal(r.evidence[0].conflicts,1);
  assert.deepEqual(r.evidence[0].groups,[]);
});
