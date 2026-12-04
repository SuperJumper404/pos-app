const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { compileFunction } = require('node:vm')
const { parseComponent, compile } = require('vue-template-compiler')

const page = parseComponent(fs.readFileSync(path.join(__dirname, '../pages/borne-appel.vue'), 'utf8'))
assert.deepEqual(compile(page.template.content).errors, [])
const timers = new Map()
const schedule = (fn, ms) => {
  const id = Symbol('timer')
  timers.set(id, { fn, ms })
  return id
}
const cancel = id => timers.delete(id)
const buildOptions = compileFunction(page.script.content.replace('export default', 'return'),
  ['setTimeout', 'setInterval', 'clearInterval', 'clearTimeout'])
const options = buildOptions(schedule, schedule, cancel, cancel)
const vm = { ...options.data(), ...options.methods, $set: (array, index, value) => { array[index] = value },
  rotation: {}, queue: [] }
const notes = []
let disconnects = 0
vm.audioEnabled = true
vm.audio = {
  state: 'running', currentTime: 10, destination: {},
  createGain: () => ({ connect() {}, disconnect() { disconnects++ }, gain: {
    setValueAtTime() {}, exponentialRampToValueAtTime() {},
  } }),
  createOscillator() {
    const note = { frequency: {}, connect() {}, disconnect() {},
      start(time) { this.startsAt = time },
      stop(time) { this.stopsAt = time },
    }
    notes.push(note)
    return note
  },
}
const rows = Array.from({ length: 24 }, (_, i) => ({ id: i + 1, status: 3, ordernumber: String(i + 1), entered: 'first' }))
vm.accept(rows)
assert.equal(vm.visible(3).length, 10)
assert.equal(vm.announcement, null)
assert.equal(notes.length, 0)
const rotation = timers.get(vm.rotation[3])
assert.equal(rotation.ms, 30000)
rotation.fn()
assert.equal(vm.visible(3)[0].id, 11)
rotation.fn()
assert.equal(vm.visible(3).length, 4)
rotation.fn()
assert.equal(vm.visible(3)[0].id, 1)
const next = [...rows, { id: 40, status: 3, entered: 'later' }, { id: 41, status: 3, entered: 'last' }]
vm.accept(next)
assert.equal(vm.announcement.id, 40)
assert.equal(vm.visible(3)[0].id, 40, 'the current call remains visible outside its rotation page')
assert.equal(vm.visible(3).length, 10)
assert.equal(notes.length, 6, 'each call uses two phrases of three notes')
assert(notes[0].frequency.value < notes[1].frequency.value && notes[1].frequency.value < notes[2].frequency.value)
assert(notes[5].stopsAt - notes[0].startsAt >= 1.8 && notes[5].stopsAt - notes[0].startsAt <= 2.2)
assert.equal(timers.get(vm.announcementTimer).ms, 5000)
vm.accept(next)
assert.equal(vm.queue.length, 1)
assert.equal(notes.length, 6, 'repeated polling does not play the current call again')
timers.get(vm.announcementTimer).fn()
assert.equal(vm.announcement.id, 41)
assert.equal(notes.length, 12)
vm.accept(rows.slice(0, 4))
assert.equal(vm.announcement, null)
assert.equal(disconnects, 2, 'successive or closed announcements disconnect their old audio output')
assert.equal(vm.rotation[3], undefined)
vm.baseline = false
vm.accept(next)
assert.equal(vm.announcement, null)
assert.equal(notes.length, 12, 'reconnection is silent')
vm.accept([...next, { id: 42, status: 3, entered: 'newest' }])
assert.equal(vm.announcement.id, 42)
vm.toggleSound()
assert.equal(vm.audioEnabled, false)
assert.equal(disconnects, 3, 'muting interrupts the active call')
