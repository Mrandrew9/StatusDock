// Protect the worker from excessive responses and limit concurrent requests.
export const maxServices=200
export async function readFeed(response) {
  const limit=2*1024*1024
  const reader=response.body.getReader()
  const decoder=new TextDecoder()
  let size=0,body=''
  while (true) {
    const {done,value}=await reader.read()
    if (done) break
    size+=value.byteLength
    if (size>limit) {
      await reader.cancel()
      throw Error('Feed exceeds 2 MiB')
    }
    body+=decoder.decode(value,{stream:true})
  }
  return JSON.parse(body+decoder.decode())
}

export async function mapLimited(items,task) {
  let index=0
  const results=[]
  async function run() {
    while (index<items.length) {
      const i=index++
      results[i]=await task(items[i])
    }
  }
  await Promise.all(Array.from({length:Math.min(items.length,8)},run))
  return results
}

export function boundedResult(result) {
  if (new TextEncoder().encode(JSON.stringify(result)).length<=24576) return result
  return {level:result.level,detail:'Large feed. Open the vendor page for details.'}
}
