// Only the final Base58 digits matter. 58^6 * 256 fits inside 53 bits.
const alphabet='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
export function matchesSuffix(bytes:Uint8Array,suffix:string) {
  if(!suffix || suffix.length>6) return false
  let target=0
  for(const char of suffix) {
    const n=alphabet.indexOf(char)
    if(n<0)return false
    target=target*58+n
  }
  const modulus=58**suffix.length
  let rem=0
  for(const b of bytes)rem=(rem*256+b)%modulus
  return rem===target
}
