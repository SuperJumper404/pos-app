const assert = require('assert')
const fs = require('fs')
const path = require('path')
const vm = require('vm')

const source = fs.readFileSync(path.join(__dirname, '../store/users.js'), 'utf8')
  .replace(/^import .*\r?\n/gm, '')
  .replace(/export const /g, 'const ')
const load = vm.compileFunction(source + '\nreturn actions', ['defaultMutations', 'EasyAccess', 'require'])
const actions = load(() => ({}), () => ({}), require)

async function verifyLoginError(failure, expectedMessage) {
  const calls = []
  const result = await actions.postLogin.call({
    $axios: { post: () => Promise.reject(failure) },
  }, { dispatch: (...args) => calls.push(args) }, {})
  assert.equal(result, false)
  assert.deepStrictEqual(calls, [['set/message', expectedMessage]])
}

Promise.all([
  verifyLoginError(new Error('no response'), 'Connexion impossible.'),
  verifyLoginError({ response: { data: { message: 'Accès refusé.' } } }, 'Accès refusé.'),
]).then(() => {
  console.log('login error handling tests passed')
}).catch((error) => {
  console.error(error)
  process.exitCode = 1
})
