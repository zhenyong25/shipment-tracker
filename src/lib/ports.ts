/** Where the ports and airports on the map are. Add a line here when the map doesn't know a place. */
export interface Place { name: string; lat: number; lon: number; air: boolean; /** Two letters, such as MY. */ country: string }

// Name | latitude | longitude | other names and codes, separated by commas. The country is the start of a seaport's code, as in MYPKG.
const SEAPORTS = `
Port Klang|3.00|101.35|Port Kelang,Klang,Kelang,Westport,Northport,MYPKG
Penang|5.41|100.36|Butterworth,Georgetown,MYPEN
Pasir Gudang|1.44|103.91|Johor,MYPGU
Tanjung Pelepas|1.36|103.55|PTP,MYTPP
Kuantan|3.97|103.43|MYKUA
Kuching|1.56|110.35|Senari,MYKCH
Sibu|2.29|111.83|MYSBW
Bintulu|3.26|113.07|MYBTU
Miri|4.39|113.98|MYMYY
Labuan|5.27|115.24|MYLBU
Kota Kinabalu|5.99|116.08|Sepanggar,Sepangar,MYBKI
Sandakan|5.84|118.11|MYSDK
Lahad Datu|5.02|118.33|MYLDU
Tawau|4.24|117.88|MYTWU
Singapore|1.27|103.80|SGSIN
Bangkok|13.70|100.57|THBKK
Laem Chabang|13.08|100.88|THLCH
Songkhla|7.22|100.58|THSGZ
Ho Chi Minh City|10.76|106.75|Ho Chi Minh,Cat Lai,VNSGN
Cai Mep|10.53|107.03|Vung Tau,VNCMT
Da Nang|16.12|108.21|Danang,VNDAD
Haiphong|20.86|106.70|Hai Phong,VNHPH
Sihanoukville|10.64|103.50|KHKOS
Yangon|16.77|96.17|Rangoon,MMRGN
Muara|5.02|115.07|Brunei,BNMUA
Jakarta|-6.10|106.88|Tanjung Priok,IDJKT
Semarang|-6.94|110.42|IDSRG
Surabaya|-7.20|112.73|Tanjung Perak,IDSUB
Belawan|3.78|98.69|Medan,IDBLW
Manila|14.60|120.95|PHMNL
Cebu|10.31|123.92|PHCEB
Hong Kong|22.33|114.13|HKHKG
Shenzhen|22.48|113.89|Shekou,Chiwan,CNSHK,CNSZX
Yantian|22.57|114.27|CNYTN
Guangzhou|22.75|113.60|Nansha,Huangpu,CNNSA,CNCAN
Xiamen|24.46|118.07|CNXMN
Fuzhou|25.98|119.45|CNFOC
Ningbo|29.93|121.85|CNNGB
Shanghai|31.23|121.60|Yangshan,Waigaoqiao,CNSHA
Zhangjiagang|31.96|120.40|CNZJG
Taicang|31.60|121.20|CNTAG
Nanjing|32.20|118.80|CNNKG
Lianyungang|34.74|119.45|CNLYG
Qingdao|36.02|120.22|CNTAO
Yantai|37.55|121.39|CNYNT
Dalian|38.95|121.75|CNDLC
Tianjin|38.98|117.75|Xingang,Tianjin Xingang,CNTXG,CNTSN
Keelung|25.14|121.75|TWKEL
Taichung|24.26|120.52|TWTXG
Kaohsiung|22.59|120.30|TWKHH
Busan|35.08|128.83|Pusan,KRPUS
Ulsan|35.50|129.38|KRUSN
Gwangyang|34.90|127.68|Kwangyang,KRKAN
Incheon|37.45|126.60|KRINC
Tokyo|35.60|139.79|JPTYO
Yokohama|35.44|139.67|JPYOK
Nagoya|35.05|136.85|JPNGO
Osaka|34.64|135.42|JPOSA
Kobe|34.67|135.22|JPUKB
Moji|33.95|130.96|JPMOJ
Hakata|33.62|130.39|Fukuoka,JPHKT
Chittagong|22.31|91.80|Chattogram,BDCGP
Colombo|6.95|79.85|LKCMB
Kolkata|22.54|88.30|Calcutta,INCCU
Chennai|13.10|80.30|Madras,INMAA
Kattupalli|13.31|80.35|INKAT
Visakhapatnam|17.69|83.28|Vizag,INVTZ
Cochin|9.97|76.26|Kochi,INCOK
Nhava Sheva|18.95|72.95|Jawaharlal Nehru,JNPT,Mumbai,INNSA
Mundra|22.74|69.70|INMUN
Karachi|24.83|66.98|Port Qasim,PKKHI
Jebel Ali|25.01|55.06|Dubai,AEJEA
Dammam|26.50|50.20|SADMM
Jeddah|21.48|39.17|SAJED
Hamad|25.01|51.61|Doha,QAHMD
Mombasa|-4.05|39.65|KEMBA
Durban|-29.88|31.02|ZADUR
Port Said|31.25|32.31|EGPSD
Mersin|36.80|34.64|TRMER
Istanbul|40.97|28.69|Ambarli,TRIST
Piraeus|37.94|23.62|GRPIR
Genoa|44.41|8.92|ITGOA
Barcelona|41.35|2.16|ESBCN
Valencia|39.44|-0.32|ESVLC
Algeciras|36.13|-5.43|ESALG
Le Havre|49.48|0.12|FRLEH
Antwerp|51.27|4.35|BEANR
Rotterdam|51.95|4.14|NLRTM
Bremerhaven|53.58|8.55|DEBRV
Hamburg|53.53|9.95|DEHAM
Felixstowe|51.95|1.32|GBFXT
Southampton|50.90|-1.43|GBSOU
London Gateway|51.50|0.49|GBLGP
Gothenburg|57.69|11.86|SEGOT
Gdansk|54.38|18.71|PLGDN
Vancouver|49.29|-123.10|CAVAN
Seattle|47.58|-122.35|Tacoma,USSEA
Oakland|37.80|-122.31|USOAK
Los Angeles|33.74|-118.26|Long Beach,USLAX,USLGB
Houston|29.68|-95.00|USHOU
Savannah|32.12|-81.14|USSAV
New York|40.67|-74.05|Newark,USNYC
Manzanillo|19.06|-104.31|MXZLO
Santos|-23.95|-46.31|BRSSZ
Fremantle|-32.05|115.74|AUFRE
Adelaide|-34.79|138.49|AUADL
Melbourne|-37.82|144.92|AUMEL
Sydney|-33.97|151.21|Port Botany,AUSYD
Brisbane|-27.38|153.17|AUBNE
Auckland|-36.84|174.78|NZAKL
Tauranga|-37.66|176.18|NZTRG
`
// The same, with the country at the end
const AIRPORTS = `
Kuala Lumpur|2.75|101.71|KUL,KLIA,Sepang|MY
Subang|3.13|101.55|SZB|MY
Penang|5.30|100.28|PEN|MY
Johor Bahru|1.64|103.67|JHB,Senai|MY
Kuching|1.48|110.34|KCH|MY
Kota Kinabalu|5.94|116.05|BKI|MY
Singapore|1.36|103.99|SIN,Changi|SG
Bangkok|13.69|100.75|BKK,Suvarnabhumi|TH
Ho Chi Minh City|10.82|106.65|SGN,Ho Chi Minh|VN
Hanoi|21.22|105.81|HAN|VN
Jakarta|-6.13|106.66|CGK|ID
Surabaya|-7.38|112.79|SUB|ID
Manila|14.51|121.02|MNL|PH
Hong Kong|22.31|113.92|HKG|HK
Shenzhen|22.64|113.81|SZX|CN
Guangzhou|23.39|113.31|CAN|CN
Xiamen|24.54|118.13|XMN|CN
Shanghai|31.14|121.81|PVG|CN
Beijing|40.08|116.58|PEK,Peking|CN
Taipei|25.08|121.23|TPE,Taoyuan|TW
Seoul|37.46|126.44|ICN,Incheon|KR
Tokyo Narita|35.77|140.39|NRT,Narita,Tokyo|JP
Tokyo Haneda|35.55|139.78|HND,Haneda|JP
Osaka|34.43|135.24|KIX,Kansai|JP
Nagoya|34.86|136.81|NGO|JP
Dhaka|23.84|90.40|DAC|BD
Colombo|7.18|79.88|CMB|LK
Chennai|12.99|80.17|MAA|IN
Bengaluru|13.20|77.71|BLR,Bangalore|IN
Mumbai|19.09|72.87|BOM|IN
Delhi|28.57|77.10|DEL,New Delhi|IN
Dubai|25.25|55.36|DXB|AE
Doha|25.27|51.61|DOH|QA
Istanbul|41.26|28.74|IST|TR
Frankfurt|50.03|8.57|FRA|DE
Luxembourg|49.63|6.21|LUX|LU
Amsterdam|52.31|4.76|AMS,Schiphol|NL
Paris|49.01|2.55|CDG,Charles de Gaulle|FR
Milan|45.63|8.72|MXP,Malpensa|IT
London|51.47|-0.45|LHR,Heathrow|GB
Los Angeles|33.94|-118.41|LAX|US
San Francisco|37.62|-122.38|SFO|US
Chicago|41.97|-87.91|ORD|US
New York|40.64|-73.78|JFK|US
Anchorage|61.17|-150.00|ANC|US
Toronto|43.68|-79.63|YYZ|CA
Perth|-31.94|115.97|PER|AU
Melbourne|-37.67|144.84|MEL|AU
Sydney|-33.95|151.18|SYD|AU
Brisbane|-27.38|153.12|BNE|AU
Auckland|-37.01|174.79|AKL|NZ
`
const plain = (s: string) => ` ${s.toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim()} `

const read = (list: string, air: boolean) =>
  list.trim().split('\n').flatMap((line) => {
    const [name, lat, lon, others, land] = line.split('|') as [string, string, string, string, string?]
    const place: Place = { name, lat: Number(lat), lon: Number(lon), air, country: land ?? others.split(',').find((x) => /^[A-Z]{5}$/.test(x))!.slice(0, 2) }
    return [name, ...others.split(',')].map((alias) => ({ alias: plain(alias), place }))
  })
const byLength = (a: { alias: string }, b: { alias: string }) => b.alias.length - a.alias.length
const sea = read(SEAPORTS, false).sort(byLength)
const air = read(AIRPORTS, true).sort(byLength)

/** Finds the place a job's port refers to, such as "PORT KLANG (WESTPORT TERMINAL)". The longest name that fits wins. */
export function findPlace(text: string | undefined, byAir: boolean): Place | undefined {
  const words = plain(text ?? '')
  // Three-letter codes are only trusted when nothing else is written, because they can be ordinary words.
  const fits = ({ alias }: { alias: string }) => (alias.length === 5 ? words === alias : words.includes(alias))
  return (byAir ? air : sea).find(fits)?.place
}
export const allPlaces = () => [...new Set([...sea, ...air].map((x) => x.place))]
