/**
 * Battery information of portable speakers, like the Sonos Roam and Move.
 */
export interface BatteryStatus {
  /** State of charge in percent */
  Level?: number;
  /** Raw value reported by the speaker, like `BATTERY`, `USB_POWER` or `SONOS_CHARGING_RING` */
  PowerSource?: string;
  /** `true` when the speaker is not running on its battery */
  PowerConnected?: boolean;
  Health?: string;
  Temperature?: string;
}

/**
 * Parse the XML served at `/status/batterystatus`.
 *
 * @returns undefined when the speaker does not report battery information.
 */
export function parseBatteryStatus(xml: string): BatteryStatus | undefined {
  const data = new Map<string, string>();
  for (const [, name, value] of xml.matchAll(/<Data name="(\w+)">([^<]*)<\/Data>/g)) {
    data.set(name, value.trim());
  }
  if (data.size === 0) return undefined;

  const level = parseInt(data.get('Level') ?? '', 10);
  const powerSource = data.get('PowerSource');
  return {
    Level: Number.isNaN(level) ? undefined : level,
    PowerSource: powerSource,
    PowerConnected: powerSource === undefined ? undefined : powerSource !== 'BATTERY',
    Health: data.get('Health'),
    Temperature: data.get('Temperature'),
  };
}

/**
 * Request the battery status from a speaker.
 *
 * @returns undefined when the speaker does not support it.
 * @throws when the speaker cannot be reached or returns an unexpected error.
 */
export async function getBatteryStatus(host: string, port = 1400): Promise<BatteryStatus | undefined> {
  const response = await fetch(`http://${host}:${port}/status/batterystatus`, { signal: AbortSignal.timeout(5000) });
  if (response.status === 404) return undefined;
  if (!response.ok) throw new Error(`Battery status request failed with status ${response.status}`);
  return parseBatteryStatus(await response.text());
}
