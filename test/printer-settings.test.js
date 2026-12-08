const assert = require('node:assert/strict')
const { test } = require('node:test')
const Vue = require('vue')
const { component } = require('./helpers/vue-component')('components/settings/PrinterSettings.vue')

function editor(settings, saveSettings = () => true) {
  return new Vue({ ...component, propsData: { settings, saveSettings } })
}

test('adding a kitchen printer enables printing on validation and only saves kitchen settings', async () => {
  const saved = []
  const vm = editor({
    smart_print_app: '1',
    shop_printer_ip: '192.168.1.20',
    kitchen_printer_mode: 'default',
    auto_print_order_tickets: 0,
  }, patch => { saved.push(patch); return true })

  vm.openPrinter()
  vm.setRole('kitchen')
  assert.equal(vm.draft.automatic, true)
  Object.assign(vm.draft.destinations[0], { name: 'Cuisine chaud', ip: '192.168.1.42' })
  vm.addDestination()
  Object.assign(vm.draft.destinations[1], { name: 'Cuisine froid', ip: '192.168.1.43' })
  await vm.save()
  assert.deepEqual(JSON.parse(JSON.stringify(saved[0])), {
    kitchen_printer_mode: 'smartprint',
    kitchen_printer_ip: '192.168.1.42',
    kitchen_printer_destinations: [
      { name: 'Cuisine chaud', ip: '192.168.1.42' },
      { name: 'Cuisine froid', ip: '192.168.1.43' },
    ],
    auto_print_order_tickets: true,
  })
  assert.equal(vm.dialog, false)
  vm.$destroy()
})

test('editing a kitchen destination keeps its automatic setting and validates the local IP', () => {
  const vm = editor({
    kitchen_printer_mode: 'smartprint',
    kitchen_printer_ip: '172.20.1.6',
    auto_print_order_tickets: '0',
  })
  vm.openPrinter('kitchen')
  assert.equal(vm.draft.automatic, false)
  assert.equal(vm.draft.destinations[0].ip, '172.20.1.6')
  vm.draft.destinations[0].ip = '8.8.8.8'
  assert.equal(vm.canSave, false)
  vm.draft.mode = 'cloud'
  assert.equal(vm.canSave, true)
  assert.deepEqual(vm.printerPatch, {
    kitchen_printer_mode: 'cloud',
    kitchen_printer_ip: null,
    auto_print_order_tickets: false,
  })
  vm.$destroy()
})

test('cash setting rejects duplicates and saves both named agents for distinct IPs', () => {
  const vm = editor({ smart_print_app: 1, shop_printer_ip: '192.168.1.20' })
  vm.openPrinter('cash')
  vm.addDestination()
  Object.assign(vm.draft.destinations[1], { name: 'Arrière-caisse', ip: '192.168.1.20' })
  assert.equal(vm.canSave, false)
  vm.draft.destinations[1].ip = '192.168.1.21'
  assert.equal(vm.canSave, true)
  assert.deepEqual(Array.from(vm.printerPatch.cash_printer_destinations, agent => ({ ...agent })), [
    { name: 'Caisse', ip: '192.168.1.20' },
    { name: 'Arrière-caisse', ip: '192.168.1.21' },
  ])
  vm.$destroy()
})

test('an operator must be released from the first cash printer before assignment to a second', () => {
  const settings = {
    smart_print_app: true,
    cash_printer_destinations: [
      { name: 'Caisse 1', ip: '192.168.1.20', userIds: [11] },
      { name: 'Caisse 2', ip: '192.168.1.21' },
    ],
  }
  const vm = new Vue({ ...component, propsData: {
    settings, saveSettings: () => true, users: [{ id: 11, username: 'Caissier' }], usersLoaded: true,
  } })
  vm.openPrinter('cash')
  const [first, second] = vm.draft.destinations
  const operator = vm.usersForDestination(second).find(user => user.id === 11)
  assert.equal(operator.disabled, true)
  assert.match(operator.username, /Caisse 1/)
  assert.equal(vm.usersForDestination(first)[0].disabled, undefined)
  vm.assignUsers(second, [11])
  assert.deepEqual(Array.from(first.userIds), [11])
  assert.deepEqual(Array.from(second.userIds), [])
  vm.assignUsers(first, [])
  assert.equal(vm.usersForDestination(second)[0].disabled, undefined)
  vm.assignUsers(second, [11])
  assert.deepEqual(JSON.parse(JSON.stringify(vm.printerPatch.cash_printer_destinations)), [
    { name: 'Caisse 1', ip: '192.168.1.20' },
    { name: 'Caisse 2', ip: '192.168.1.21', userIds: [11] },
  ])
  assert.deepEqual(Array.from(settings.cash_printer_destinations[0].userIds), [11])
  vm.$destroy()
})

test('saving a cash printer without SmartPrint leaves the previous address and kitchen destination intact', async () => {
  const saved = []
  const vm = editor({ smart_print_app: 1, shop_printer_ip: '192.168.1.42' },
    patch => { saved.push(patch); return false })
  vm.openPrinter('cash')
  vm.draft.mode = 'cloud'
  await vm.save()
  assert.deepEqual(saved, [{ smart_print_app: false }])
  assert.equal(vm.dialog, true)
  assert.match(vm.error, /Impossible d’enregistrer/)
  vm.$destroy()
})
