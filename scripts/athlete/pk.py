import gzip,struct,json,numpy as np
A='/tmp/pkgs/ara/package/assets/'
def pack(f):
    d=open(A+f,'rb').read()
    if d[:2]==b'\x1f\x8b': d=gzip.decompress(d)
    n=struct.unpack('<I',d[4:8])[0]; h=json.loads(d[8:8+n]); o=8+n
    o=(o+3)//4*4 if (len(d)-(o))%4 else o
    end=max(a['offset']+a['length']*np.dtype(a['type'].replace('Array','').lower()).itemsize for a in h['arrays'])
    o=len(d)-end if len(d)-end>=8+n else o
    return h['meta'],{a['name']:np.frombuffer(d,dtype=a['type'].replace('Array','').lower(),count=a['length'],offset=o+a['offset']) for a in h['arrays']}
