const POS=trObj({1:'Carry',2:'Mid',3:'Offlane',4:'Suporte 4',5:'Suporte 5'});
const PREF_W=[1,.85,.6,.25,0];
const IMPACT={1:1,2:1,3:.75,4:.45,5:.3};
const MEDALS=['','Herald','Guardian','Crusader','Archon','Legend','Ancient','Divine','Immortal'];
const API='https://api.opendota.com/api';
const STORE='dota-roles-v2', CACHE='dota-roles-cache:';
const TTL=6*3600e3, NAME_TTL=24*3600e3, OFFSET=76561197960265728n;

// Lista padrão de jogadores (base de segurança). A lista em uso fica no banco D1 do Worker e é
// editada por qualquer pessoa em "Gerenciar jogadores". Se o banco estiver vazio (por exemplo, após
// `DELETE FROM players;` no console do D1), o app recria a lista a partir daqui.
const DEFAULT_PLAYERS=[
 {name:'Alef',prefs:[1,3,2,4,5],accounts:[
   {url:'https://steamcommunity.com/id/maybemeaning/'},
   {url:'https://steamcommunity.com/profiles/76561198336088202/'},
   {url:'https://steamcommunity.com/profiles/76561198057147682/'}]},
 {name:'Amaury',prefs:[4,3,2,5,1],accounts:[{url:'https://steamcommunity.com/profiles/76561198087424639/'}]},
 {name:'Atleta',prefs:[5,1,4,3,2],accounts:[{url:'https://steamcommunity.com/profiles/76561198036234287/'}]},
 {name:'Bernardo',prefs:[4,5,2,3,1],accounts:[{url:'https://steamcommunity.com/profiles/76561198070067697/'}]},
 {name:'Daniel',prefs:null,accounts:[{url:'https://steamcommunity.com/profiles/76561198094572313/'}]},
 {name:'Fred',prefs:null,accounts:[{url:'https://steamcommunity.com/profiles/76561198051125930/'}]},
 {name:'Lua',prefs:[5,4,3,1,2],accounts:[{url:'https://steamcommunity.com/profiles/76561198149527799/'}]},
 {name:'Mainarti',prefs:[2,4,5,1,3],accounts:[{url:'https://steamcommunity.com/id/titiomainarti/'}]},
 {name:'Mario',prefs:[3,4,2,5,1],accounts:[{url:'https://steamcommunity.com/id/astopho/'}]},
 {name:'Olavo',prefs:[5,4,3,2,1],accounts:[{url:'https://steamcommunity.com/id/olavohaase/'}]},
 {name:'Thales',prefs:[4,1,2,3,5],accounts:[{url:'https://steamcommunity.com/id/SpaceAndroid2/'}]},
 {name:'Zanadreis',prefs:[2,4,5,3,1],accounts:[{url:'https://steamcommunity.com/id/zanadreis/'}]}
];
// Versão do app: atualizada a cada mudança publicada (MAJOR.MINOR.PATCH) e mostrada no rodapé.
const APP_VERSION='2.40.1', APP_DATE='2026-12-07';
// Configuração (só pelo código-fonte)
const STEAM_PROXY='https://steam-proxy.amaurymeireles.workers.dev'; // Cloudflare Worker em worker/src/ (rotas em worker/src/routes/)
const OPENDOTA_KEY=''; // opcional; a página é pública, então qualquer chave aqui fica visível
const DEFAULT_SETTINGS={w:{pref:35,perf:25,exp:20,rank:10,rot:10,syn:10},days:90,limit:100,ranked:true,rot:false,syn:false};
