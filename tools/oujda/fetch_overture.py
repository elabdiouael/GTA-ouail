import requests,io,re,sys,json,concurrent.futures as cf
import pyarrow.parquet as pq, pyarrow as pa, pyarrow.compute as pc
B="https://overturemaps-us-west-2.s3.amazonaws.com/"; REL="release/2026-12-16.0/"
S=requests.Session(); S.mount("https://",requests.adapters.HTTPAdapter(pool_maxsize=64,max_retries=4))
class R(io.RawIOBase):
    def __init__(s,k,size): s.k=k;s.n=size;s.p=0;s.cache={}
    def readable(s):return True
    def seekable(s):return True
    def tell(s):return s.p
    def seek(s,o,w=0):
        s.p={0:0,1:s.p,2:s.n}[w]+o; return s.p
    def read(s,n=-1):
        if n<0:n=s.n-s.p
        if n==0 or s.p>=s.n:return b''
        r=S.get(B+s.k,headers={"Range":f"bytes={s.p}-{min(s.n,s.p+n)-1}"},timeout=60); r.raise_for_status()
        s.p+=len(r.content); return r.content
    def readinto(s,b):
        d=s.read(len(b)); b[:len(d)]=d; return len(d)
def ls(theme,typ):
    out=[];tok=None
    while 1:
        p={"list-type":2,"prefix":f"{REL}theme={theme}/type={typ}/"}
        if tok:p["continuation-token"]=tok
        t=S.get(B,params=p,timeout=60).text
        out+= [(k,int(n)) for k,n in re.findall(r"<Key>(.*?)</Key>.*?<Size>(\d+)</Size>",t,re.S)]
        m=re.search(r"<NextContinuationToken>(.*?)<",t)
        if not m:return out
        tok=m.group(1)
def fetch(theme,typ,bb,cols=None):
    fs=ls(theme,typ); print(theme,typ,len(fs),"files",file=sys.stderr)
    def job(f):
        k,n=f
        pf=pq.ParquetFile(R(k,n)); md=pf.metadata
        idx={md.schema.column(i).path:i for i in range(md.num_columns)}
        rg=[]
        for g in range(md.num_row_groups):
            r=md.row_group(g); st=lambda c:r.column(idx[c]).statistics
            if st("bbox.xmin").min<=bb[2] and st("bbox.xmax").max>=bb[0] and st("bbox.ymin").min<=bb[3] and st("bbox.ymax").max>=bb[1]: rg.append(g)
        if not rg:return None
        t=pf.read_row_groups(rg,columns=cols)
        b=t["bbox"].combine_chunks()
        m=pc.and_(pc.and_(pc.less(b.field("xmin"),bb[2]),pc.greater(b.field("xmax"),bb[0])),pc.and_(pc.less(b.field("ymin"),bb[3]),pc.greater(b.field("ymax"),bb[1])))
        t=t.filter(m); return t if len(t) else None
    with cf.ThreadPoolExecutor(32) as ex: r=[x for x in ex.map(job,fs) if x is not None]
    return pa.concat_tables(r) if r else None
if __name__=="__main__":
    bb=[float(x) for x in sys.argv[3].split(",")]; t=fetch(sys.argv[1],sys.argv[2],bb)
    print(t.num_rows); print(t.schema.names); pq.write_table(t,sys.argv[4])
