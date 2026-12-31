// SPDX-License-Identifier: MIT
// Original examples. Substitution stays inside training. Named places and
// venue types recur across tasks so that an entity alone is a weak cue.
export const training = []
function add(lang, label, texts, slots) {
  for (const text of texts) {
    const variants = text.includes('~') ? slots : ['']
    for (const slot of variants) training.push([text.replace('~',slot),label,lang])
  }
}

const destinations = ['halte Kenanga','museum kota','bandara','restoran Bambu','taman','rumah makan','kantor pos']
const kinds = ['restoran','apotek','kedai kopi','toko buku','hotel']
add('id','SearchPlace',[
  'Cari ~ yang masih buka di sekitar kampus','Di mana ada ~ dekat pelabuhan',
  'Ada rekomendasi ~ di daerah sini','Mana ~ terdekat dari kosku',
  'Butuh ~ yang bagus di tengah kota','Tolong carikan ~ di sepanjang jalur ini',
  'Ada ~ nggak di sini','Dimana ~ terdekat yang buka pagi',
  'Daftar ~ di Surabaya','Tunjukkan pilihan ~ paling dekat',
  'Gue lagi nyari ~ murah nih','Tahu ~ yang lumayan di sekitar sini',
  'Sekitar penginapan ada ~ apa saja','Cariin ~ deket sini dong',
  'Coba temukan ~ di dekat stasiun','Mau rekomendasi tempat makan enak di Cirebon',
  'Ada warung nasi terdekat gak','Bisa cari ATM atau bank dekat rumah',
  'Lagi pengin makan Jepang, ada saran tempat di sini'
],kinds)
add('id','GetDirections',[
  'Bagaimana cara menuju ~','Lewat mana kalau jalan kaki ke ~',
  'Dari rumah ke ~ naik bus nomor berapa','Gimana caranya ke ~ naik angkot',
  'Petunjuk arah ke ~ dong','Kasih rute tercepat ke ~ dari kantor',
  'Kalau mau ke ~ lewat jalan apa','Dari terminal ke ~ naik apa ya',
  'Arahkan saya menuju ~','Gimana jalannya dari ~ ke pantai',
  'Bus mana yang lewat ~','Rute sepeda dari ~ ke pasar',
  'Di simpang depan belok mana buat ke ~','Bagaimana saya bisa sampai di ~',
  'Ke ~ naik kereta turun di mana','Naik apa dari ~ ke kampus',
  'Tunjukkan jalan ke ~','Minta navigasi ke ~ dari sini',
  'Cara paling cepat ke ~ pake motor','Ke ~ lewat mana nih',
  'Panduan jalan dari rumah sakit ke ~','Mau ke ~ mesti belok kiri atau kanan'
],destinations)
add('id','GetPlaceDetails',[
  'Jam buka ~ berapa','Kapan ~ tutup hari Jumat','Nomor telepon ~ dong',
  'Di mana alamat lengkap ~','Apakah ~ punya akses kursi roda',
  'Ada parkir di ~ nggak','Apa ~ buka hari libur','Jam berapa ~ mulai beroperasi',
  'Cek detail ~','Boleh bawa hewan ke ~','Berapa harga tiket masuk ~',
  '~ tutup jam berapa malam ini','Saya perlu nomor kontak ~',
  'Apa fasilitas yang tersedia di ~','Ada wifi gratis di ~',
  'Apakah ~ masih buka sekarang','Bisa bayar pakai kartu di ~',
  'Saya mau lihat ulasan ~','Apakah ~ menyediakan toilet',
  'Alamat persis ~ di jalan apa'
],destinations)
add('id','GetWeather',[
  'Bagaimana prakiraan cuaca di ~','Suhu ~ siang ini berapa derajat',
  'Kira kira turun hujan tidak di ~ besok','Apa perlu payung di ~ pagi ini',
  'Hari ini berawan atau cerah di ~','Gimana cuaca ~ akhir pekan depan',
  'Di ~ ada badai nggak','Hujan di ~ sampai jam berapa',
  'Peluang hujan sore ini di ~','Apakah udara di ~ dingin',
  'Kapan salju turun di ~','Seberapa kencang angin di ~',
  'Cek ramalan cuaca buat ~','Besok di ~ panas gak ya',
  'Di ~ sekarang berapa suhu udaranya','Langit ~ bakal mendung atau enggak',
  'Kelembapan di ~ hari ini','Bakal gerimis di ~ nanti'
],['Medan','sini','sekitar pantai','Jakarta'])
add('id','BookRestaurant',[
  'Pesankan meja di restoran ~ buat empat orang','Reservasi makan malam di ~',
  'Aku mau booking meja untuk dua di ~','Buatkan reservasi di ~ jam tujuh',
  'Mau pesan tempat makan siang di ~ buat kami berlima','Tolong reservasi meja dekat jendela di ~',
  'Bisa pesen meja di ~ buat berdua','Booking restoran ~ untuk enam tamu',
  'Amankan satu meja untuk saya di ~','Pesan meja di kedai ~ Jumat ini',
  'Boleh minta reservasi restoran ~ untuk besok','Pesen tempat untuk dinner di ~',
  'Saya mau buat reservasi buat tiga orang di ~','Tolong booking tempat di ~ nanti malam',
  'Bisa pesan satu meja buat dua orang di ~','Minta meja di ~ untuk rombongan kami'
],['Bambu','Kafe Sari','Rasa','Langit Senja'])
add('id','oos',[
  'Tolong pesankan ojek ke ~','Belikan tiket pesawat ke Jakarta',
  'Kirim makanan dari ~','Ingatkan saya ke ~ besok pagi','Batalkan pesanan di ~',
  'Saya sudah di ~','Pesan kamar hotel semalam','Pesan nasi goreng dua bungkus',
  'Kenapa restoran saya tutup','Beli meja kayu untuk ruang tamu',
  'Carikan taksi dari ~','Berapa harga sewa mobil dari bandara',
  'Ubah alamat tagihan','Aplikasi cuaca saya rusak','Pesan tiket kereta ke Medan',
  'Di mana ya','Cara apa','Kapan bukanya','Boleh booking','Minta rute dong','Dekat sini',
  'Yang mana','Bisa bantu','Bagaimana caranya','Di sana masih buka','Dua orang',
  'Cari restoran atau pesan meja di Bambu','Jam buka ~ dan bakal hujan nggak',
  'Saya butuh nomor telepon ~ dan rute ke sana','~',
  'Saya mau membatalkan reservasi meja','Batalkan reservasi di restoran ayam',
  'Hapus booking untuk malam ini','Cancel pesanan makan siang','Pesan kopi dan makan malam untuk diantar',
  'Mau ke mana','Ke mana arah ini','Tolong tunjukkan jalannya','Lewat mana','Saya mau jalan',
  'Mau ke sana naik apa','Cari di dekat sana','Tolong cariin dong','Di mana itu',
  'Tadi hujan deras','Restoran baru saya','Toko buku','Jam berapa','Alamatnya','Gimana',
  'Meja yang mana','Tempat makan','Pesan yang itu','Saya butuh nomor ponsel','Bisa minta satu',
  'Cari tempat makan dan pesan meja dekat jendela','Arah ke museum atau restoran terdekat',
  'Daftar lagu hujan','Kapan pesanan saya sampai','Batalkan reservasi di hotel'
],destinations)

const goals=['the post office','Rose Café','the river pier','City Hall']
add('en','SearchPlace',[
  'Can you find a ~ around town','I need a nearby ~ with parking',
  'Any recommendations for a good ~ near me','Show me the nearest ~ to my office',
  'Is there a ~ in the area','Where can I find a cheap ~',
  'Locate the closest ~ please','What are the best ~ options nearby',
  'Where is a ~ around here','List every ~ close to campus',
  'Looking for a ~ open late','Is there a decent ~ within walking distance',
  'Recommend a ~ near the harbour','Find me the nearest open ~',
  'Any good places to eat downtown','Suggest a sushi spot near my hotel',
  'Which is the closest cash machine','I need somewhere to buy books'
],['restaurant','museum','pharmacy','café','grocery store'])
add('en','GetDirections',[
  'How do I get from the port to ~','Which bus goes to ~',
  'What route should I take to ~','Can you direct me to ~',
  'Which way do I turn for ~','Give me directions to ~ from my house',
  'Show me the fastest way to ~','I need walking directions from ~ to the docks',
  'How can I reach ~ on foot','Navigate from the airport to ~',
  'How do we drive to ~','Is it left or right to get to ~',
  'What train takes me to ~','Route from my hotel to ~ by bike',
  'How do I get to ~ by subway','What is the best way to get from ~ to the park',
  'Which stop should I get off at for ~','Tell me how to walk to ~',
  'How to get to ~','Give me a route to ~ avoiding tolls'
],goals)
add('en','GetPlaceDetails',[
  'What are the opening hours for ~','Does ~ have parking',
  'How much does it cost to visit ~','Is ~ open on holidays',
  'Can I get a phone number for ~','What time does ~ close',
  'Is ~ wheelchair accessible','Tell me the exact address of ~',
  'What time does ~ open tomorrow','How can I contact ~',
  'Does ~ accept credit cards','When does ~ shut for the day',
  'Read the reviews for ~','Does ~ offer free wifi',
  'Are dogs allowed at ~','Are there restrooms at ~','Is ~ still open now',
  'Can I park my car at ~','Tell me more about ~'
],goals)
add('en','GetWeather',[
  'Will it rain in ~ tonight','What is the temperature in ~ today',
  'How is the weather in ~','Do we need umbrellas in ~',
  'Is it likely to snow in ~','Give me the forecast for ~',
  'What is the chance of rain in ~','Will it be sunny in ~ tomorrow',
  'How cold is it in ~','Is ~ windy in the afternoon',
  'Current humidity in ~','Any storms expected in ~ next week',
  'When will the rain stop in ~','How hot will it get in ~',
  'Is it cloudy in ~ now','Will ~ be foggy in the morning',
  'What will the weather be like in ~ on Friday'
],['Sydney','my area','New York','Madrid'])
add('en','BookRestaurant',[
  'Reserve a table for three at ~','Book dinner for the two of us at ~',
  'I want a restaurant reservation at ~ this evening',
  'Can I book a table at ~ tomorrow','Please get us a table at ~ for lunch',
  'Make a dinner reservation at ~ for Tuesday','Reserve four seats at ~ at 8',
  'Table for six at ~ please','Book us a booth at ~','Save a table for me at ~',
  'I would like to dine at ~ with a party of five','Make a booking at ~ for two tonight',
  'Set up a lunch reservation for three people at ~','Can we have a table for ten at ~',
  'Get a reservation at ~ this weekend','Please reserve a spot for brunch at ~'
],['Rose Café','Citrus Kitchen','Fino','the steakhouse'])
add('en','oos',[
  'Do I need to cancel my table for two','Please cancel my reservation at Bistro R',
  'Cancel the restaurant reservation','Cancel my table booking','I want my food delivered tonight',
  'How do I get my order','How do I use this app','Can you take me there now',
  'What is the address','What is the number','Is that still open','The restaurant',
  'Find it please','Near me','Is it close','Directions please','Which way',
  'Book the usual','Dinner','What about the weather app','My weather station broke',
  'Book a table and tell me how to get to the café','Which bus or the closest train',
  'I just left ~','~','Order a taxi to ~','Buy a ticket for ~',
  'Get a ride from ~ to the station','What day is it','Send a parcel to ~',
  'Remind me to go to ~','Book a flight for me','Book a hotel in Madrid',
  'How much is a train ticket','Cancel the dinner booking','Cancel my order at ~',
  'Deliver food from ~','Order pizza for two','How do I change my address',
  'Call my sister','What happened to the weather app','Find my keys',
  'Is it open','Where is it','Where should I go','Which one','A table','Reserve it',
  'Any recommendations','Show me directions','How do I get there','At what time',
  'Find a good restaurant and book a table for me','Weather and hours for ~',
  'Does ~ have parking and how do I get there','Tell me about yourself'
],goals)

add('es','SearchPlace',[
  'Dónde hay un ~ por aquí','Cuál es el ~ más cercano a mi casa','Busca un ~ cerca de mí',
  'Me recomiendas algún ~ en el barrio','Hay algún ~ abierto cerca',
  'Dónde está el ~ más cercano','Necesito encontrar un ~ barato','Muéstrame un ~ cerca de la plaza',
  'Busco un ~ en el centro','Dónde puedo encontrar un buen ~',
  'Algún ~ cerca de la oficina','Recomiéndame un ~ por la zona',
  'Quiero opciones para comer cerca','Hay alguna farmacia cerca de aquí'
],['restaurante','café','hotel','supermercado'])
add('es','GetDirections',[
  'Cómo llego a ~','Qué autobús va a ~','Indícame el camino a ~',
  'Qué ruta debo tomar para ir a ~','Cómo ir andando a ~',
  'Cómo puedo llegar a ~ desde aquí','Dónde giro para ir a ~',
  'Cuál es la ruta más rápida a ~','Cómo se llega a ~ en metro',
  'Dame indicaciones para llegar a ~','Por dónde voy a ~ desde la playa',
  'Qué bus tomo para ir a ~'
],['la biblioteca','la plaza','la estación','Casa Azul'])
add('es','GetPlaceDetails',[
  'Cuál es la dirección de ~','A qué hora cierra ~','Cuál es el teléfono de ~',
  'Tiene aparcamiento ~','Horario de apertura de ~','Abre ~ los domingos',
  'Hay wifi en ~','A qué hora abre ~','Cuánto cuesta la entrada a ~',
  'Hay acceso para sillas de ruedas en ~','Se puede pagar con tarjeta en ~'
],['Casa Azul','la estación','la piscina','la biblioteca'])
add('es','GetPlaceDetails',[
  'A qué hora abre el ~','Cuál es la dirección del ~','Qué teléfono tiene el ~',
  'A qué hora cierra el ~','El ~ tiene aparcamiento','Horario del ~'
],['teatro','museo','supermercado','restaurante','acuario'])
add('es','GetWeather',[
  'Cómo está el tiempo en ~','Va a llover en ~ esta tarde','Qué temperatura hace en ~',
  'Qué tiempo hará mañana en ~','Pronóstico del clima en ~','Hace frío en ~',
  'Saldrá el sol en ~','Hay lluvia en ~','Hace mucho calor en ~',
  'Va a nevar en ~','Llevo paraguas a ~','Qué clima hay en ~'
],['Madrid','Granada','Cali','Valencia'])
add('es','BookRestaurant',[
  'Reserva una mesa para dos en ~','Quiero reservar para cenar en ~',
  'Puedes reservar mesa para el viernes en ~','Necesito una reserva para tres en ~',
  'Una mesa en ~ para cuatro personas','Reservar restaurante para dos en ~',
  'Hazme una reserva en ~ mañana','Quisiera una mesa para cenar en ~',
  'Me consigues una mesa para comer en ~','Quiero reservar una mesa en ~'
],['Casa Azul','El Faro','La Viña','Casa Norte'])
add('es','oos',[
  'Dónde queda','Qué hora es','Hazlo por favor','La misma de ayer',
  'Pide un taxi a la plaza','Cómprame un billete a Sevilla','Qué día es hoy',
  'Quiero reservar una habitación','Cómo puedo cambiar el idioma del teléfono',
  'Llévame un café a casa','Cancela mi pedido','Envía un mensaje a Juan',
  'Cómo se va','Dónde está eso','Cuál es el camino','Busca por aquí','Un restaurante',
  'Cancela la reserva para mañana','Reserva una habitación para dos','Quiero comida a domicilio',
  'Busca el horario y reserva una mesa','Quiero la ruta y el clima de Madrid'
])

add('fr','SearchPlace',[
  'Où trouver un ~ près de moi','Cherche un ~ dans le quartier',
  'Quel est le ~ le plus proche de la gare','Tu connais un bon ~ dans le coin',
  'Je cherche un ~ ouvert à proximité','Où est le ~ le plus proche',
  'Y a-t-il un ~ près de la plage','Peux-tu me recommander un ~',
  'Trouve-moi un ~ dans les environs','Un ~ pas loin du centre',
  'Une bonne adresse pour manger près du port','Où y a-t-il une pharmacie ici'
],['restaurant','café','parc','magasin'])
add('fr','GetDirections',[
  'Comment aller à ~ en bus','Quel chemin pour ~','Comment se rendre à ~ depuis le port',
  'Quel bus prendre pour aller à ~','Montre-moi la route pour ~',
  'Comment je fais pour rejoindre ~','Comment arriver à ~ à pied',
  'Quel itinéraire pour ~ depuis la gare','Je tourne où pour rejoindre ~',
  'Quel est le trajet le plus court vers ~','Comment y aller depuis ~ à vélo'
],['la tour','la mairie','la clinique','la gare centrale'])
add('fr','GetPlaceDetails',[
  'Quels sont les horaires de ~','À quelle heure ferme ~','Quel est le numéro de téléphone de ~',
  'Quelle est l’adresse de ~','Y a-t-il un parking à ~','Est-ce que ~ ouvre le dimanche',
  'Est-ce que ~ est accessible en fauteuil roulant','À quelle heure ouvre ~',
  'Est-ce que ~ est ouverte le soir','Combien coûte l’entrée à ~',
  'Comment contacter ~'
],['la tour','la mairie','la clinique','la piscine'])
add('fr','GetPlaceDetails',[
  'À quelle heure ouvre le ~','Comment contacter le ~','Le ~ est-il accessible',
  'Est-ce que le ~ est encore ouvert','Quelles sont les heures de fermeture du ~',
  'Quel est le numéro du ~','Où se trouve le parking du ~','Donne-moi l’adresse du ~'
],['restaurant','bureau de poste','théâtre','café','magasin'])
add('fr','GetWeather',[
  'Quel temps fait-il à ~','Va-t-il pleuvoir à ~ demain','Météo de ~ ce soir',
  'Quelle est la température à ~','Quel temps fera-t-il à ~ ce weekend',
  'Est-ce qu’il neige à ~','Prévisions météo pour ~','Il fait chaud à ~',
  'Faut-il un parapluie à ~','Il y a du vent à ~','Risque de pluie à ~ samedi'
],['Paris','Lyon','Nice','Bruxelles'])
add('fr','BookRestaurant',[
  'Réserve une table pour trois chez ~','Je voudrais réserver chez ~ pour ce midi',
  'Une table pour deux chez ~ s’il vous plaît','Faire une réservation chez ~ pour samedi soir',
  'Peux-tu réserver une table chez ~','Je veux réserver pour dîner chez ~',
  'Trouve-nous une table chez ~ pour cinq personnes','Réservation pour le déjeuner chez ~',
  'Il nous faut une table pour quatre chez ~','J’aimerais réserver chez ~ demain'
],['Paul','Marcel','Louise','Coco'])
add('fr','oos',[
  'Où ça','La même chose','Deux personnes','C’est ouvert','Dis-moi quand',
  'Réserve une chambre à la mer','Commande un taxi pour la gare','Achète un billet pour Lyon',
  'Comment changer de mot de passe','Annule ma commande','Appelle Marie',
  'Je suis à la gare','Envoie un colis','Un café à emporter',
  'Comment y aller','Un restaurant','Quand est-ce que ça ouvre','Près de moi',
  'Annule ma réservation de table','Faire une réservation de chambre à Paris',
  'Donne-moi la météo et le trajet pour Nice','Trouve un café et réserve une table'
])

// Development examples for model and threshold selection. No expansion.
export const validation = {
  id: {
    SearchPlace:['Restoran padang yang dekat penginapan mana ya','Tolong cari bengkel terdekat','Ada kafe buat kerja di sekitar alun alun','Rekomendasi toko bunga di Semarang dong'],
    GetDirections:['Dari halte utara ke balai kota jalan kaki gimana','Kalau ke kampus mending naik bus apa','Arah ke kebun raya dari pusat kota','Lewat mana kalo mau ke rumah sakit'],
    GetPlaceDetails:['Boleh minta alamat Kafe Tiga','Museum sejarah buka sampai jam berapa','Ada tempat parkir di Pelangi Mall','Nomor telepon toko Suka apa ya'],
    GetWeather:['Apakah besok bakal hujan di Bogor','Cuaca di Malang siang nanti','Suhu saat ini di kota saya','Lagi panas nggak di Batam'],
    BookRestaurant:['Pesan meja untuk kami berempat di Soto Jaya','Reservasi di restoran ikan untuk dua orang','Tolong booking lima kursi buat makan siang','Buat reservasi untuk makan malam di kafe biru'],
    oos:['Jalan ke mana','Kapan ya','Sudah dekat','Mau cek dulu','Alamat yang mana','Pesan tiket kereta ke Solo','Tolong order makanan','Kirim nomor teleponku ke Ibu','Batalkan reservasi makan malam','Alarm jam tujuh pagi','Cari hotel dan rute ke bandara','Bagaimana cara menyimpan foto']
  },
  en: {
    SearchPlace:['Any seafood restaurants near the bridge','Find an open grocery nearby','Which bakery is closest to my flat','Can you recommend a good bar downtown'],
    GetDirections:['Can you show me the way to the zoo','Which tram should I take to the stadium','Directions from the beach to the tower','How can I walk from the hotel to the gym'],
    GetPlaceDetails:['Does the gallery open on Sundays','Do they allow dogs at Luna café','What is the address of the ice rink','When does Tea Garden close tonight'],
    GetWeather:['Any rain due in Dublin','Weather update for Berlin','Is it going to be cold in Paris','Temperature tomorrow morning in Denver'],
    BookRestaurant:['Get a table for two at Pine','Please book lunch for the family at Lotus','I need to reserve a table for next Saturday','Make a reservation at The Fox for us'],
    oos:['Maybe later','The closest one','What about tomorrow','Get it for me','Can you take me there','Where did I leave my wallet','Reserve a room in London','Change my flight','I need a refund for dinner','Get me a taxi to Uptown','Book dinner and give me driving directions','Order me a new phone']
  },
  es: {
    SearchPlace:['Busca una librería cercana','Hay un parque por aquí','Me recomiendas un sitio para comer en Lima'],
    GetDirections:['Cómo llego al palacio desde la estación','Qué ruta sigo para llegar al faro','Qué metro tomo para el estadio'],
    GetPlaceDetails:['A qué hora cierra el mercado','Cuál es la dirección del Teatro Rojo','Número de teléfono del museo'],
    GetWeather:['Lloverá en Buenos Aires el sábado','Qué tiempo hace ahora en León','Pronóstico para Bogotá'],
    BookRestaurant:['Una mesa para dos en el Patio','Puedes reservar para comer en Mar y Sal','Reserva para seis en Cielo el domingo'],
    oos:['Quiero ir','Otra vez','Llama un taxi','Compra comida para mi gato','Cambia mi número','Necesito un vuelo a Perú','Pide dos cafés','Dime el tiempo y la ruta al puerto']
  },
  fr: {
    SearchPlace:['Un bon endroit pour manger à proximité','Trouve un hôtel pas loin','Où est la pharmacie la plus proche'],
    GetDirections:['Comment aller au musée','Quel bus pour le stade','Donne-moi le trajet à pied vers le théâtre'],
    GetPlaceDetails:['À quelle heure ouvre le parc','Adresse du café Lilas','Est-ce que le musée a un parking'],
    GetWeather:['Va-t-il neiger demain à Nantes','Quelle météo à Grenoble','Il va pleuvoir cette nuit'],
    BookRestaurant:['Réservez une table au bistro pour deux','Réservation pour cinq chez Louis','Je veux une table pour une personne à midi'],
    oos:['Comment faire','Pour moi aussi','On y va','Appelle un taxi pour moi','Commande un gâteau','Trouve mon portable','Achète des fleurs','Réserve une chambre pour deux à Nantes']
  }
}
