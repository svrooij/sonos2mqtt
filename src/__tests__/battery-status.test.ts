import { describe, it, expect, vi, afterEach } from 'vitest'
import { getBatteryStatus, parseBatteryStatus } from '../battery-status'

const header = '<?xml version="1.0" ?>\n<?xml-stylesheet type="text/xsl" href="/xml/review.xsl"?>'
const portable = (powerSource: string) => `${header}<ZPSupportInfo><LocalBatteryStatus>
<Data name="Health">GREEN</Data>
<Data name="Level">85</Data>
<Data name="Temperature">NORMAL</Data>
<Data name="PowerSource">${powerSource}</Data>
</LocalBatteryStatus></ZPSupportInfo>`

describe('battery status', () => {
  afterEach(() => { vi.unstubAllGlobals() })

  it('parses the status of a portable speaker', () => {
    expect(parseBatteryStatus(portable('SONOS_CHARGING_RING'))).toEqual({
      Level: 85,
      PowerSource: 'SONOS_CHARGING_RING',
      PowerConnected: true,
      Health: 'GREEN',
      Temperature: 'NORMAL',
    })
  })

  it('reports no power connected when running on battery', () => {
    expect(parseBatteryStatus(portable('BATTERY'))?.PowerConnected).toBe(false)
  })

  it('returns undefined for speakers without a battery', () => {
    expect(parseBatteryStatus(`${header}<ZPSupportInfo></ZPSupportInfo>`)).toBeUndefined()
  })

  it('returns undefined when the endpoint does not exist', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 404 })))
    await expect(getBatteryStatus('192.168.1.100')).resolves.toBeUndefined()
  })

  it('throws on other errors, so it will be retried', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 500 })))
    await expect(getBatteryStatus('192.168.1.100')).rejects.toThrow('500')
  })
})
