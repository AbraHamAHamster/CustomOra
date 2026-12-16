import bs58 from 'bs58'
import {matchesSuffix} from './vanity'

// Preview only. The private key is non-extractable, never posted or persisted.
// A live launch must retain its own signer until the mint has been created.
self.onmessage=async()=>{
  try{
    for(let i=1;i<=1_500_000;i++){
      const pair=await crypto.subtle.generateKey('Ed25519',false,['sign','verify']) as CryptoKeyPair
      const bytes=new Uint8Array(await crypto.subtle.exportKey('raw',pair.publicKey))
      if(matchesSuffix(bytes,'ora')){
        self.postMessage({count:i,address:bs58.encode(bytes)})
        return
      }
      if(i%2000===0)self.postMessage({count:i})
    }
    self.postMessage({error:'No match this run. Try again.'})
  }catch{self.postMessage({error:'Ed25519 requires a recent browser and a secure connection.'})}
}
