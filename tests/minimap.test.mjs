import test from 'node:test';
import assert from 'node:assert/strict';
import { mapProjection } from '../src/minimap.js';
import { normalizeViews, stateFromJSON } from '../src/model.js';

test('map includes distant sleeping cards, negative positions and the visible area', () => {
  const view = {x:-650,y:-900,width:1300,height:800};
  const cards = [{x:-2600,y:25,width:567,height:265},{x:5000,y:670,width:405,height:116}];
  const map = mapProjection(cards,view,228,145);
  for (const box of [...cards,view]) {
    for(const [x,y] of [[box.x,box.y],[box.x+box.width,box.y+box.height]]) {
      const p = map.project(x,y);
      assert.ok(p.x>=8.99 && p.x<=219.01 && p.y>=8.99 && p.y<=136.01);
      const actual = map.unproject(p.x,p.y);
      assert.ok(Math.hypot(actual.x-x,actual.y-y)<.00001);
    }
  }
  assert.deepEqual(mapProjection([],view,200,120).project(0,-500),{x:100,y:60});
});

test('saved views survive local load and portable import, rejecting invalid cameras', () => {
  const camera={title:'Arte de fondo',x:-600.125,y:197,zoom:.217};
  const state={version:1,active:'board',boards:[{id:'board',title:'Arte',cards:[],views:[camera,null,{}, {...camera,zoom:0}]}]};
  for (const local of [false,true]) assert.deepEqual(stateFromJSON(JSON.stringify(state), {local}).boards[0].views,[camera]);
  assert.equal(normalizeViews(Array(100).fill(camera)).length,50);
  assert.deepEqual(normalizeViews([{...camera, x:Infinity}]),[]);
  delete state.boards[0].views;
  assert.equal(Object.hasOwn(stateFromJSON(JSON.stringify(state)).boards[0],'views'),false);
});
