import concurrent.futures, pathlib, struct, subprocess, zlib
root = pathlib.Path(__file__).resolve().parent
url = 'https://fastdl.mongodb.org/windows/mongodb-windows-x86_64-8.0.12.zip'
def fetch(name, a, b):
    path = root / name
    subprocess.run(['curl.exe','-fLsS','--max-time','180','--range',f'{a}-{b-1}','-o',str(path),url],check=True)
    assert path.stat().st_size == b-a
    return path
with concurrent.futures.ThreadPoolExecutor(max_workers=9) as pool:
    jobs = [pool.submit(fetch,'tail',784848429,784913965)]
    start,end = 37528,29415610
    step = (end-start+7)//8
    jobs += [pool.submit(fetch,f'part{i}',start+i*step,min(end,start+(i+1)*step)) for i in range(8)]
    paths = [j.result() for j in jobs]
tail = paths[0].read_bytes()
j = tail.index(b'PK\x01\x02')
while True:
    h = struct.unpack_from('<4s6H3L5H2L',tail,j)
    name = tail[j+46:j+46+h[10]].decode()
    if name.endswith('/bin/mongod.exe'): break
    j += 46+h[10]+h[11]+h[12]
data = b''.join(p.read_bytes() for p in paths[1:])
header = struct.unpack_from('<4s5H3L2H',data)
offset = 30+header[9]+header[10]
binary = zlib.decompress(data[offset:offset+h[8]],-15)
assert len(binary)==h[9] and zlib.crc32(binary)==h[7]
(root/'mongod.exe').write_bytes(binary)
print('Local MongoDB executable extracted and CRC checked')
