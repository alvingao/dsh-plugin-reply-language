import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import vm from 'node:vm'
import React from 'react'
import * as jsxRuntime from 'react/jsx-runtime'
import * as hostBundle from '../dist/index.js'

test('the Host bundle exports the plugin surface', () => {
  assert.equal(typeof hostBundle.apply, 'function')
  assert.deepEqual(hostBundle.inject, ['systemPrompt', 'sessionProjections', 'sessions'])
  assert.equal(typeof hostBundle.Config, 'function')
})

test('the Web client bundle registers under its package name and loads with React', async () => {
  let captured
  const context = {
    window: {
      __ModuleLoader__: {
        load(entry) {
          captured = entry
        },
      },
    },
  }
  vm.runInNewContext(await readFile(new URL('../dist/client.js', import.meta.url), 'utf8'), context)

  assert.equal(captured.id, 'dsh-plugin-reply-language')
  assert.equal(typeof captured.factory, 'function')
  const client = captured.factory((id) => {
    if (id === 'react') return React
    if (id === 'react/jsx-runtime') return jsxRuntime
    throw new Error(`unexpected client import: ${id}`)
  })
  assert.equal(typeof client.apply, 'function')
  assert.deepEqual([...client.inject], ['slots', 'locale', 'remote', 'remote.commands', 'configForms'])
})
