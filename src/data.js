export const D=[
 ['mtb','Meet the Beatles!','The Beatles','#1b1b1b','#e8e2d4',3,1,0],
 ['abb','Abbey Road','The Beatles','#6f9bc4','#ffffff',2,1,0],
 ['frw',"The Freewheelin' Bob Dylan",'Bob Dylan','#b9a98a','#2e2a22',0,1,0],
 ['dgh','Greatest Hits','Bob Dylan','#2d2a4a','#f2c14e',1,1,0],
 ['pet','Pet Sounds','The Beach Boys','#3f7d4a','#fff3b0',0,1,0],
 ['rum','Rumours','Fleetwood Mac','#e9e1cf','#2b2620',0,1,0],
 ['eag','Their Greatest Hits 1971–1975','Eagles','#f1ece2','#5a3d1e',1,1,0],
 ['52s','52nd Street','Billy Joel','#1e2430','#e7c36a',3,1,0],
 ['cro','Photographs & Memories','Jim Croce','#6b4a32','#f3e3c3',0,1,0],
 ['bee','Timeless: The All-Time Greatest Hits','Bee Gees','#1f3f8f','#e8c25a',1,1,0],
 ['abg','Gold','ABBA','#111111','#d9b44a',0,1,0],
 ['ell','Ella & Louis','Ella Fitzgerald and Louis Armstrong','#d9d2c0','#1f2a44',3,1,0],
 ['bew','Bewitched','Laufey','#27406b','#f3e6c4',1,1,1,'Signed'],
 ['mot','A Matter of Time','Laufey','#c8b6e2','#2d2140',0,1,1],
 ['fol','folklore','Taylor Swift','#8c8c8c','#f2f2f2',3,1,1],
 ['a30','30','Adele','#c9b8a6','#3a2c22',0,1,1],
 ['amk','AM','Arctic Monkeys','#0d0d0d','#ffffff',1,1,1],
 ['unj','Unorthodox Jukebox','Bruno Mars','#b8292f','#f5e7c8',0,1,1],
 ['ibd','In Between Dreams','Jack Johnson','#e7d39a','#4a3a1f',1,1,1],
 ['bft','Brushfire Fairytales','Jack Johnson','#3e5f7d','#e9eef2',2,1,1],
 ['wwf','When We Were Friends','The Backseat Lovers','#4f6b3a','#f1e6c8',2,1,1],
 ['phb','Phoneboy','Phoneboy','#f4b6c9','#3b2a1e',1,1,1,'Signed'],
 ['imm','In My Mind','Lyn Lapid','#a8232e','#ffe9e0',0,.58,1,'45'],
 ['lll','La La Land','Original Soundtrack','#2a2f6e','#f7d37a',1,1,2],
 ['atl','Avatar: The Last Airbender','Original Soundtrack','#e9d9b4','#8a2c1c',1,1,2],
 ['sum','Steven Universe: The Movie','Original Soundtrack','#f5a3c7','#3b2050',1,.83,2,'10 inch'],
 ['su1','Steven Universe, Vol. 1','Original Soundtrack','#7b5aa6','#ffe8f2',3,.83,2,'10 inch'],
 ['spb','Spiral Bound','Rebecca Sugar','#e9e4f2','#3c3260',2,.83,2,'10 inch']];
// disc colour where the standard pressing is known to be coloured; everything else is black
export const VINYL={bew:'#d9661f',sum:'#ec8fb6',spb:'#c9b6e6',atl:'#4f93c9',fol:'#b9b8b2',mot:'#9cc3e4',a30:'#efe8da',unj:'#c2272d',ibd:'#f0cf63',bft:'#5d9bc9',wwf:'#5f7f45',phb:'#f3b3c6',imm:'#b3202c',lll:'#2b3f8e',su1:'#f2a7c8',abg:'#cfa83a'};
// how each coloured pressing looks: marble (swirled), splatter (flecks of a second colour), clear (see-through tint), solid (opaque colour)
export const VSTYLE={bew:'marble',sum:'solid',spb:'clear',atl:'marble',fol:'marble',mot:'clear',a30:'solid',unj:'solid',ibd:'clear',bft:'clear',wwf:'marble',phb:'splatter',imm:'clear',lll:'splatter',su1:'splatter',abg:'solid'};
export const VINYL2={atl:'#f1efe6',fol:'#f4f3ee',wwf:'#d9cfa8',phb:'#ffffff',lll:'#f2c94c',su1:'#7fd3e8',bew:'#5a2608'};

// Spotify album ids that were checked by hand. Records without one are found by search the first time.
export const SPOTIFY_IDS = {
  frw: '0o1uFxZ1VTviqvNaYkTJek', dgh: '3V3d0884r25OnvSpM8hD0T', rum: '1bt6q2SruMsBtcerNVtpZB',
  eag: '2Lgsa7jbu86SK5zJVFCh3S', '52s': '1HmCO8VK98AU6EXPOjGYyI', cro: '17PK4yXNTBKQg5BSRIPvtd',
  bew: '1rpCHilZQkw84A3Y9czvMO', mot: '5rMOCuiWWbEBcHaKM69Hmv', a30: '21jF5jlMtzo94wbxmJ18aa',
  amk: '78bpIziExqiI9qztvNFlQu', unj: '58ufpQsJ1DS5kq4hhzQDiI', wwf: '3TSMSh5dai7WEnEGOoMXBZ',
  phb: '16pB7hpl8BrrRNnlqUF6u9', abg: '2cKZfaz7GiGtZEeQNj1RyR', bee: '3C4wWZRrQkuPx4PAnWnIpm', sum: '3RDksSu4beLjc45EKe5vYO', spb: '533iPYg1ldPbMUpYqID1mh',
  abb: '0ETFjACtuP2ADo6LFhL6HN', pet: '6GphKx2QAPRoVGWE9D7ou8', fol: '2fenSS68JI1h4Fo296JfGr', su1: '5MAx9iJP58ErRpSUdrV1Uk', bft: '23BBbqDGMhloT6f2YBecSr', atl: '3O8AxQ0FXMQw5l7PbHcn8F'
};
// search words for records whose shelf title is too short to find on its own
export const SEARCH = {
  mtb: 'album:Meet the Beatles artist:The Beatles', abb: 'album:Abbey Road artist:The Beatles',
  dgh: "album:Bob Dylan's Greatest Hits artist:Bob Dylan", pet: 'album:Pet Sounds artist:The Beach Boys',
  bee: 'album:Timeless The All-Time Greatest Hits artist:Bee Gees', abg: 'album:Gold artist:ABBA',
  ell: 'album:Ella and Louis artist:Ella Fitzgerald', fol: 'album:folklore artist:Taylor Swift',
  ibd: 'album:In Between Dreams artist:Jack Johnson', bft: 'album:Brushfire Fairytales artist:Jack Johnson',
  imm: 'In My Mind Lyn Lapid', lll: 'album:La La Land Original Motion Picture Soundtrack',
  atl: 'Avatar The Last Airbender Original Soundtrack', su1: 'album:Steven Universe Vol. 1 Original Soundtrack'
};
