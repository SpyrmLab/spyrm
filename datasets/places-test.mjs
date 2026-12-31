// SPDX-License-Identifier: MIT
// Written independently of template expansion after freezing the weights.
// Labels follow the Places 01 policy. These prompts are small diagnostics.
export const tests = {
  id: {
    SearchPlace:['Ada yg jual martabak di sekitar stasiun Bandung?', 'Cari kedai ramen terdekat yang halal', 'Aku butuh minimarket 24 jam, yang deket mana ya?', 'Rekomendasi tempat ngopi di Cikini dong'],
    GetDirections:['Bus berapa yang harus saya naiki dari Gambir menuju Monas?', 'Kalau jalan kaki ke Benteng Rotterdam lewat mana?', 'Dari masjid raya, belok kiri apa kanan buat ke pasar?', 'Rute paling aman buat gowes ke kampus Udayana gimana?'],
    GetPlaceDetails:['Taman Menteng ada parkir buat sepeda?', 'Sampai pukul berapa toko Kencana buka?', 'Alamat lengkap Warung Lestari apa, Kak?', 'Museum Angkut bisa diakses kursi roda nggak?'],
    GetWeather:['Bakal hujan nggak nanti pas pulang kantor di Depok?', 'Berapa derajat di puncak Dieng pas subuh?', 'Mau cek ramalan cuaca Bandung hari Sabtu', 'Di Lombok sekarang anginnya kencang gak?'],
    BookRestaurant:['Minta tolong booking meja untuk dua di Dapur Hijau hari Minggu', 'Reservasi di Bakmi Maju malam ini untuk delapan orang ya', 'Bisa pesenin tempat makan malam di Kafe Merah buat kami?', 'Saya mau meja buat berlima di Sate Asri tanggal 2'],
    ambiguous:['Masih bisa?', 'Bukanya kapan sih?', 'Kira-kira yang bagus yang mana?', 'Rute ke sana gimana sih?', 'Tolong cek cuaca di Jogja sama alamat Rumah Makan Sari', 'Cari restoran Padang terus pesan meja buat berlima'],
    outside:['Panggilin ojol ke bandara, ya', 'Mau bayar tagihan air pakai kartu', 'Ubah jadwal tiket pesawat ke Pekanbaru', 'Pesan dua bungkus nasi uduk dari Warung Ibu', 'Tolong kirim lokasi saya ke nomor ini', 'Butuh bantuan buka kunci ponsel']
  },
  en: {
    SearchPlace:['Is there a petrol station near the west gate?', 'I could use some lunch suggestions around Camden', 'Find a nearby playground with swings', 'Which secondhand shops are closest to the hotel?'],
    GetDirections:['How do we reach the lighthouse without a car?', 'Give me the quickest walking route from the mall to the port', 'Which bus should I catch for Market Square?', 'At the traffic lights which way do I turn for the airport?'],
    GetPlaceDetails:['At what hour does the observatory open on Saturdays?', 'Do they offer bike parking at Lincoln Road Library?', 'Can you look up the phone number for Studio Seven?', 'Are wheelchairs allowed inside the castle?'],
    GetWeather:['Will we get any sunshine in Perth next Sunday?', 'I wonder how hot it is in Mumbai right now', 'Is there rain in the forecast for Easter?', 'Do I need a coat in Dublin tomorrow?'],
    BookRestaurant:['Please reserve dinner for five at La Rosa', 'Could you get us a table at the noodle bar around noon?', 'Book the garden booth at The Swan for Saturday brunch', 'We’d like a lunch reservation for eleven people at Bex'],
    ambiguous:['Where do we turn?', 'Sometime after six please', 'Is there still space?', 'Does it have that?', 'Book a table at Lily and show me the directions', 'Find a gym or tell me the weather'],
    outside:['Order breakfast delivered to my room', 'Show me my last credit card payment', 'Can you hail a cab to the cinema?', 'Reschedule my hotel reservation', 'Find the phone I left in the car', 'Play the song about rain']
  },
  es: {
    SearchPlace:['¿Hay un restaurante vegano cerca del puerto?', 'Encuéntrame una panadería en el barrio', 'Busco un bar barato por aquí', '¿Qué cajero me queda más cerca?'],
    GetDirections:['¿Cómo llego a la catedral a pie?', '¿En qué parada bajo para ir al hospital?', 'Dime la ruta en coche desde Sevilla hasta Cádiz', '¿Qué tren debo tomar para llegar a Toledo?'],
    GetPlaceDetails:['¿A qué hora cierra la cafetería del centro?', '¿Se admiten perros en el museo de arte?', 'Quiero el teléfono de la librería Alba', '¿Tiene parking la estación central?'],
    GetWeather:['¿Qué temperatura hay hoy en Zaragoza?', '¿Va a llover esta noche en Buenos Aires?', '¿Cómo estará el clima en México mañana?', '¿Hará viento el martes en la costa?'],
    BookRestaurant:['Reserva una mesa afuera para ocho en La Casa Roja', 'Necesito una mesa para almorzar en El Muelle', 'Quiero una reserva para el martes en La Huerta', '¿Puedes reservar para cuatro en el restaurante del hotel?'],
    ambiguous:['¿Y ahora qué?', '¿Dónde es?', 'Mañana mejor', 'El más barato', 'Busca un bar y reserva para hoy', 'Dime el clima y la dirección del estadio'],
    outside:['Necesito un taxi a la estación', 'Cambia mi reserva de avión', '¿Cómo pago esta factura?', 'Mándame tres pizzas a la oficina', 'Pon una alarma a las siete', 'Cuál es mi saldo']
  },
  fr: {
    SearchPlace:['Où trouver une boulangerie près du centre ?', 'Un restaurant sympa dans ce quartier ?', 'Quel est le cinéma le plus proche de la plage ?', 'Je cherche une boutique de vélos dans le coin'],
    GetDirections:['Comment aller à la piscine en tram ?', 'Quelle ligne de métro pour rejoindre le stade ?', 'Quel itinéraire entre la gare et la plage ?', 'Faut-il tourner à gauche pour aller à la mairie ?'],
    GetPlaceDetails:['À quelle heure ferme le zoo le lundi ?', 'Les chiens sont-ils admis au Café Blanc ?', 'Je voudrais le téléphone de la galerie Renoir', 'Le parc dispose-t-il de places de parking ?'],
    GetWeather:['Quel temps demain à Lille ?', 'Va-t-il pleuvoir sur la plage ce matin ?', 'Combien de degrés fera-t-il à Bordeaux ?', 'Prévisions météo du weekend à Marseille'],
    BookRestaurant:['Réservez une table de huit au restaurant du port', 'Nous voudrions dîner à quatre chez Alain, merci de réserver', 'Une réservation pour mardi soir chez Jules', 'Garde-moi une table en terrasse au Café Vert'],
    ambiguous:['Ouvert ce soir ?', 'Lequel préférez-vous ?', 'Quel trajet ?', 'Plutôt lundi', 'Cherche un café et réserve une table pour moi', 'Donne le numéro de la mairie et le chemin pour y aller'],
    outside:['Annule ma commande de pizza', 'Combien coûte le billet de train ?', 'Réserve un taxi jusqu’à la place centrale', 'Appelle ma sœur demain', 'Change la date de mon vol', 'Trouve ma montre sur la carte']
  }
}
