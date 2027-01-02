import { createServer } from 'net'
import { Aedes } from 'aedes'
import { EventEmitter } from 'events'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('@svrooij/sonos', () => {
  const mockDevice = {
    Uuid: 'RINCON_TEST0000000001400',
    Name: 'Test Speaker',
    Host: '192.168.1.100',
    Port: 1400,
    GroupName: 'Test Speaker',
    Volume: 20,
    CurrentTrackUri: undefined as string | undefined,
    CurrentTransportStateSimple: undefined,
    Coordinator: { Uuid: 'RINCON_TEST0000000001400' },
    Events: new EventEmitter(),
    GetDeviceDescription: vi.fn().mockResolvedValue({ modelName: 'Sonos Play:1' }),
    CancelEvents: vi.fn(),
  }

  class SonosManager {
    Devices = [mockDevice]
    InitializeFromDevice = vi.fn().mockResolvedValue(true)
    InitializeWithDiscovery = vi.fn().mockResolvedValue(true)
    CheckAllEventSubscriptions = vi.fn().mockResolvedValue(undefined)
    PlayNotification = vi.fn().mockResolvedValue(true)
    PlayTTS = vi.fn().mockResolvedValue(true)
  }

  const SonosEvents = {
    AVTransport: 'avtransport',
    CurrentTrackUri: 'currentTrackUri',
    CurrentTrackMetadata: 'currentTrack',
    EnqueuedTransportUri: 'enqueuedTransportUri',
    EnqueuedTransportMetadata: 'enqueuedTransport',
    NextTrackUri: 'nextTrackUri',
    NextTrackMetadata: 'nextTrack',
    CurrentTransportState: 'transportState',
    CurrentTransportStateSimple: 'simpleTransportState',
    PlaybackStopped: 'playbackStopped',
    RenderingControl: 'renderingcontrol',
    Mute: 'muted',
    Volume: 'volume',
    Coordinator: 'coordinator',
    GroupId: 'groupid',
    GroupName: 'groupname',
    SubscriptionError: 'subscriptionError',
  }

  return { SonosManager, SonosEvents }
})

import { SonosToMqtt } from '../sonos-to-mqtt'
import { Config } from '../config'

describe('SonosToMqtt smoke test', () => {
  let broker: Aedes
  let server: ReturnType<typeof createServer>
  let port: number

  beforeEach(async () => {
    // No battery by default, and never do real requests from tests
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => new Response('<ZPSupportInfo></ZPSupportInfo>')))
    broker = await Aedes.createBroker()
    server = createServer(broker.handle)
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    port = (server.address() as { port: number }).port
  })

  afterEach(async () => {
    vi.unstubAllGlobals()
    await new Promise<void>((resolve) => {
      broker.close(() => server.close(() => resolve()))
    })
  })

  it('starts up and connects to MQTT with a known device', async () => {
    const config: Config = {
      mqtt: `mqtt://127.0.0.1:${port}`,
      prefix: 'sonos-test',
      wait: 1,
      distinct: false,
      device: '192.168.1.100',
      discovery: false,
      log: 'warning',
      friendlynames: 'name',
    }

    const app = new SonosToMqtt(config)
    const started = await app.start()
    expect(started).toBe(true)

    // Wait for MQTT to connect and publish status
    const connected = await new Promise<boolean>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('MQTT connection timed out')), 3000)
      broker.on('publish', (packet) => {
        if (packet.topic === 'sonos-test/connected') {
          clearTimeout(timeout)
          resolve(true)
        }
      })
    })

    expect(connected).toBe(true)

    app.stop()
    await new Promise<void>((resolve) => setTimeout(resolve, 200))
  })

  it('stops cleanly without errors', async () => {
    const config: Config = {
      mqtt: `mqtt://127.0.0.1:${port}`,
      prefix: 'sonos-test',
      wait: 1,
      distinct: false,
      device: '192.168.1.100',
      discovery: false,
      log: 'warning',
      friendlynames: 'name',
    }

    const app = new SonosToMqtt(config)
    await app.start()

    // Wait briefly for setup to complete
    await new Promise<void>((resolve) => setTimeout(resolve, 200))

    expect(() => app.stop()).not.toThrow()
    await new Promise<void>((resolve) => setTimeout(resolve, 200))
  })

  it('publishes the battery status of a portable speaker', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => new Response(
      '<ZPSupportInfo><LocalBatteryStatus><Data name="Level">85</Data><Data name="PowerSource">BATTERY</Data></LocalBatteryStatus></ZPSupportInfo>'
    )))
    const published: Record<string, string> = {}
    broker.on('publish', (packet) => { published[packet.topic] = packet.payload.toString() })

    const app = new SonosToMqtt({
      mqtt: `mqtt://127.0.0.1:${port}`,
      prefix: 'sonos-test',
      wait: 1,
      distinct: true,
      device: '192.168.1.100',
      discovery: false,
      log: 'warning',
      friendlynames: 'name',
    })
    await app.start()

    const expected = { Level: 85, PowerSource: 'BATTERY', PowerConnected: false }
    await vi.waitFor(() => {
      expect(JSON.parse(published['sonos-test/RINCON_TEST0000000001400']).battery).toEqual(expected)
      expect(JSON.parse(published['sonos-test/status/test-speaker/battery'])).toEqual(expected)
    }, { timeout: 3000 })

    app.stop()
    await new Promise<void>((resolve) => setTimeout(resolve, 200))
  })
})
