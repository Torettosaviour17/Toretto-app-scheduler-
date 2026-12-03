import http from 'node:http';
const port=Number(process.env.PORT||10000);
const started=new Date().toISOString();
const json=(res,status,data)=>{res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store','access-control-allow-origin':'*'});res.end(JSON.stringify(data))};
const server=http.createServer((req,res)=>{
 const path=new URL(req.url,'http://localhost').pathname;
 if(req.method==='GET'&&path==='/health')return json(res,200,{status:'ok',service:'after-dark-render-staging',started});
 if(req.method==='GET'&&path==='/ready')return json(res,503,{status:'migration_pending',database:false,authentication:false,providers:false,worker:false});
 return json(res,503,{error:'Migration staging backend: production API disabled until authentication, storage and provider connections are verified'});
});
server.listen(port,'0.0.0.0',()=>console.log('After Dark migration staging health service listening on',port));
