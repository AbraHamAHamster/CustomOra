// Server-only library for a future authenticated Lovable Cloud function.
// Never pass a JWT through a browser or a VITE_* variable. This module exposes
// no HTTP endpoint. The caller must enforce auth, quotas and upload consent.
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
  const image = await pin(new Blob([bytes], { type: 'image/webp' }), 'logo.webp')
  const metadata = {
    name: d.name.trim(),
    symbol: d.symbol,
    description: d.description,
    image,
    ...(d.website ? { external_url: d.website } : {}),
  }
  const uri = await pin(
    new Blob([JSON.stringify(metadata)], { type: 'application/json' }),
    'metadata.json',
  )
  return { image, uri }
}
