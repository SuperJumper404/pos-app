const isLocalPrinterIp = (value) => {
  if (typeof value !== 'string') return false
  const ip = value.trim()
  const octets = ip.split('.')
  return octets.length === 4 &&
    octets.every(octet => /^(0|[1-9]\d{0,2})$/.test(octet) && Number(octet) <= 255) &&
    /^(10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.)/.test(ip)
}

function requestSmartPrint(fetchPrint, destination, options) {
  if (!Array.isArray(destination)) {
    return fetchPrint(`http://${destination}:8989/print`, options)
  }

  const ips = [...new Set(destination.map(agent => agent?.ip))]
    .filter(ip => ip === '127.0.0.1' || isLocalPrinterIp(ip))
  return Promise.all(ips.map(async (ip) => {
    try {
      const response = await fetchPrint(`http://${ip}:8989/print`, {
        ...options,
        targetAddressSpace: ip === '127.0.0.1' ? 'loopback' : 'local',
      })
      if (!response?.ok) return 'failed'
      const result = await response.json?.()
      if (result?.success === false) return 'failed'
      return result?.partial === true ? 'partial' : 'sent'
    } catch {
      return 'failed'
    }
  })).then((results) => {
    const ok = results.some(result => result !== 'failed')
    const partial = ok && results.some(result => result !== 'sent')
    return { ok, partial, json: () => Promise.resolve({ success: ok, partial }) }
  })
}

function notifySmartPrint(dispatch, result) {
  if (!result.ok) {
    return dispatch?.('notifications/error', 'Aucun agent SmartEat Print n’a confirmé l’envoi.', { root: true })
  }
  if (result.partial) {
    return dispatch?.('notifications/warning', 'Impression partielle. Vérifiez le journal SmartEat Print.', { root: true })
  }
  return dispatch?.('notifications/success', 'Impression envoyée.', { root: true })
}

module.exports = { isLocalPrinterIp, requestSmartPrint, notifySmartPrint }
