const { ACCESS } = require('./staffRoles')

const splitPrepayment = 'counter_split_prepaid'
const terminalPrepayment = 'counter_terminal_prepaid'

const isExpressPrepayment = payment => payment === splitPrepayment || payment === terminalPrepayment

const expressPrepaymentScope = user => {
  if (!user?.shopid || !user?.id || user.session_subject !== 'staff' || user.access == null) return null
  const access = Number(user.access)
  const authorized = access === ACCESS.ADMIN ||
    (access === ACCESS.CASHIER && Array.isArray(user.module_permissions) && user.module_permissions.includes('cashregister'))
  return authorized ? `${user.shopid}:${user.id}` : null
}

module.exports = { splitPrepayment, terminalPrepayment, isExpressPrepayment, expressPrepaymentScope }
