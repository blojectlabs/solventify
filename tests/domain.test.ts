import test from 'node:test'
import assert from 'node:assert/strict'
import { validAddress } from '../src/domain/address.ts'
import { units, amountString, normalizeAmountDraft, amountModelValue } from '../src/domain/amounts.ts'

test('Solana public key format and byte length', () => {
  assert.equal(validAddress('11111111111111111111111111111111'), true)
  assert.equal(validAddress('So11111111111111111111111111111111111111112'), true)
  assert.equal(validAddress('1111111111111111111111111111111'), false)
  assert.equal(validAddress('0OIl'), false)
})

test('Precision is exact for SOL and SPL assets', () => {
  assert.equal(units('0.000000001', 'SOL'), 1n)
  assert.equal(units('1.123456789', 'SOL'), 1123456789n)
  assert.equal(units('1.1234567', 'USDC'), null)
  assert.equal(units('3.05', 'USDC'), 3050000n)
  assert.equal(units('-1', 'SOL'), null)
  assert.equal(units('1e3', 'SOL'), null)
  assert.equal(units('2', 'UNKNOWN'), null)
  assert.equal(amountString(3050000n, 'USDC'), '3.05')
  assert.equal(amountString(-1n, 'SOL'), '-0.000000001')
})

test('Amount edits preserve draft behavior', () => {
  assert.equal(normalizeAmountDraft(',5', 'SOL'), '0.5')
  assert.equal(normalizeAmountDraft('1.', 'USDC'), '1.')
  assert.equal(amountModelValue('1.'), '1')
  assert.equal(normalizeAmountDraft('1.0000001', 'BOCE'), null)
  assert.equal(normalizeAmountDraft('abc', 'SOL'), null)
})
