'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const { readPartyMusic, changePartyMusic } = require('./partyMusicTable')
const { changeMode, setModeEnabled } = require('./partyMusicState')

test('missing separate party music row starts in karaoke mode', async () => {
  const table = { getEntity: async () => { throw Object.assign(new Error('not found'), { statusCode: 404 }) } }
  const result = await readPartyMusic(table)
  assert.equal(result.state.mode, 'karaoke')
  assert.equal(result.revision, 0)
})

test('creates and updates only separate party-music partition', async () => {
  let row = null
  const calls = []
  const table = {
    async getEntity() {
      if (!row) throw Object.assign(new Error('not found'), { statusCode: 404 })
      return row
    },
    async createEntity(entity) {
      calls.push(entity)
      row = { ...entity, etag: 'v1' }
    },
    async updateEntity(entity, operation, options) {
      assert.equal(operation, 'Replace')
      assert.equal(options.etag, 'v1')
      calls.push(entity)
      row = { ...entity, etag: 'v2' }
    },
  }
  const first = await changePartyMusic(table, state => changeMode(setModeEnabled(state, 'pre-party', true), 'pre-party'))
  const second = await changePartyMusic(table, state => changeMode(setModeEnabled(state, 'after-party', true), 'after-party'))
  assert.equal(first.revision, 1)
  assert.equal(second.revision, 2)
  assert.deepEqual(calls.map(call => call.partitionKey), ['party-music', 'party-music'])
  assert.deepEqual(calls.map(call => call.rowKey), ['state', 'state'])
  const saved = (await readPartyMusic(table)).state
  assert.equal(saved.mode, 'after-party')
  assert.deepEqual(saved.enabledModes, { 'pre-party': true, 'after-party': true })
})
