// Server-only library. The live path receives fixed-size raw pixels after wallet authentication.
// Never pass a JWT through a browser or a VITE_* variable. This module exposes
// no HTTP endpoint. The caller must enforce auth, quotas and upload consent.
import { encode64 } from '../src/launchApi'
import { encode } from 'fast-png'
import { metadataIssues, type Launch } from '../src/model'

/**
 * Pins the WebP logo first, then a metadata document that references its IPFS URI.
 * Both files are public. The caller should obtain consent before invoking this
 * helper and keep the Pinata token in server-side secret storage.
 *
 * Returns the logo URI in `image` and the metadata URI in `uri`. If the second
 * upload fails, the first file may still be pinned in the owner's account.
 */
export async function uploadMetadata(d: Launch, jwt: string, request: typeof fetch = fetch) {
  if (!jwt) throw Error('PINATA_JWT is missing.')
  const bad = metadataIssues(d)
  if (bad.length || d.description.length > 500 || d.website.length > 200)
    throw Error(bad[0] || 'Metadata too long.')
  if (d.image.length > 2_800_000 || !/^data:image\/webp;base64,[a-zA-Z0-9+/]+=*$/.test(d.image))
    throw Error('Expected a WebP logo.')
  const bytes = Uint8Array.from(atob(d.image.split(',')[1]), (c) => c.charCodeAt(0))
  if (
    bytes.length > 2 * 1024 * 1024 ||
    new TextDecoder().decode(bytes.slice(0, 4)) !== 'RIFF' ||
    new TextDecoder().decode(bytes.slice(8, 12)) !== 'WEBP'
  )
    throw Error('Invalid WebP file.')
  return uploadFiles(d, jwt, request, new Blob([bytes], { type: 'image/webp' }), 'logo.webp')
}

export type Publisher = (d: Launch, pixels: Uint8Array) => Promise<{ image: string; uri: string }>
export const profileUrl = (mint: string) => 'https://customora.fun/t/' + mint + '.json'

export function cloudPublisher(
  base: string,
  key: string,
  mint: string,
  request: typeof fetch = fetch,
): Publisher {
  return async (d, pixels) => {
    if (!key || pixels.length !== 256 * 256 * 4) throw Error('Invalid upload.')
    const uri = profileUrl(mint)
    const image = uri.replace(/\.json$/, '.png')
    const data = encode({ width: 256, height: 256, data: pixels, channels: 4, depth: 8 })
    const metadata = {
      name: d.name.trim(),
      symbol: d.symbol,
      description: d.description,
      ...(d.taxBps
        ? { attributes: [{ trait_type: 'Fixed transfer tax', value: d.taxBps / 100 + '%' }] }
        : {}),
      image,
      ...(d.website ? { external_url: d.website } : {}),
      ...(d.twitter || d.telegram
        ? {
            extensions: {
              ...(d.twitter ? { twitter: d.twitter } : {}),
              ...(d.telegram ? { telegram: d.telegram } : {}),
            },
          }
        : {}),
    }
    const response = await request(base + '/rest/v1/customora_profiles', {
      method: 'POST',
      headers: {
        apikey: key,
        ...(key.startsWith('sb_') ? {} : { Authorization: 'Bearer ' + key }),
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify({ mint, metadata, logo_png: encode64(data) }),
      redirect: 'error',
      signal: AbortSignal.timeout(12000),
    })
    if (!response.ok) throw Error('Cloud rejected profile.')
    return { image, uri }
  }
}

export async function uploadLaunchAssets(
  d: Launch,
  pixels: Uint8Array,
  jwt: string,
  request: typeof fetch = fetch,
) {
  if (!jwt || pixels.length !== 256 * 256 * 4) throw Error('Invalid upload.')
  const png = encode({ width: 256, height: 256, data: pixels, channels: 4, depth: 8 })
  return uploadFiles(d, jwt, request, new Blob([new Uint8Array(png)], { type: 'image/png' }), 'logo.png')
}

async function uploadFiles(d: Launch, jwt: string, request: typeof fetch, logo: Blob, filename: string) {
  async function pin(blob: Blob, name: string) {
    const form = new FormData()
    form.append('network', 'public')
    form.append('file', blob, name)
    const response = await request('https://uploads.pinata.cloud/v3/files', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + jwt },
      body: form,
      redirect: 'error',
      signal: AbortSignal.timeout(20000),
    })
    if (!response.ok) throw Error('Pinata rejected the upload.')
    const { data } = await response.json()
    if (typeof data?.cid !== 'string' || !/^[a-zA-Z0-9]{32,128}$/.test(data.cid))
      throw Error('Invalid upload receipt.')
    return 'ipfs://' + data.cid
  }
  const image = await pin(logo, filename)
  const metadata = {
    name: d.name.trim(),
    symbol: d.symbol,
    description: d.description,
    ...(d.taxBps
      ? { attributes: [{ trait_type: 'Fixed transfer tax', value: d.taxBps / 100 + '%' }] }
      : {}),
    image,
    ...(d.website ? { external_url: d.website } : {}),
    ...(d.twitter || d.telegram
      ? {
          extensions: {
            ...(d.twitter ? { twitter: d.twitter } : {}),
            ...(d.telegram ? { telegram: d.telegram } : {}),
          },
        }
      : {}),
  }
  const uri = await pin(
    new Blob([JSON.stringify(metadata)], { type: 'application/json' }),
    'metadata.json',
  )
  return { image, uri }
}
