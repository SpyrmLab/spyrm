// SPDX-License-Identifier: MIT
// Original English evaluation prompts. Each pack has 16 routing cases and
// eight out-of-scope cases. Keep this edition fixed and out of training.
export const edition='field-01'
export const packs={
  tools:[
    ['Which page explains how to import a CSV into the dashboard?', 'docs'],
    ['I need a working example of the pagination options in the SDK.', 'docs'],
    ['Point me to the reference for the export command.', 'docs'],
    ['Is there a walkthrough for setting up the client on a shared machine?', 'docs'],

    ['Did the most recent patch fix the blurry icons on Windows?', 'releases'],
    ['Which release first supported nested folders?', 'releases'],
    ['I skipped two versions. What changed in the desktop app?', 'releases'],
    ['Pull up the changelog for the March build.', 'releases'],

    ['Everyone here is getting a 503 from the API. Any incident in progress?', 'status'],
    ['Has the service recovered from this morning’s outage?', 'status'],
    ['Check whether the file servers are online at the moment.', 'status'],
    ['Uploads just stopped across three offices. Is the platform having trouble?', 'status'],

    ['Please put a support agent on this ticket.', 'human'],
    ['I need a person to review the charge on my subscription.', 'human'],
    ['Could someone from the team call me about my locked account?', 'human'],
    ['Escalate my case to a supervisor, please.', 'human'],

    ['Check the status of the parcel I mailed last week.', 'oos'],
    ['When will the studio release the next episode?', 'oos'],
    ['Help me write a quick start guide for our board game.', 'oos'],
    ['What time does the support act go on stage tonight?', 'oos'],
    ['Is the northbound train running on time today?', 'oos'],
    ['Sort these receipts by month and add up the totals.', 'oos'],
    ['Translate the words “service outage” into Italian.', 'oos'],
    ['Set a reminder to update my grocery list after lunch.', 'oos']
  ],
  inbox:[
    ['The price on my invoice is higher than the amount at checkout.', 'billing'],
    ['Can I pay the balance in three installments?', 'billing'],
    ['My bank shows two charges for a single order.', 'billing'],
    ['Could you send an itemized receipt for yesterday’s purchase?', 'billing'],

    ['The courier marked my parcel delivered but the porch is empty.', 'delivery'],
    ['Can the driver leave my order at the front desk?', 'delivery'],
    ['My tracking page hasn’t moved since Monday. Where’s the box?', 'delivery'],
    ['Please reroute the shipment to a pickup point.', 'delivery'],

    ['These boots pinch. Can I swap them for a wider pair?', 'returns'],
    ['I need a prepaid label to send this coat back.', 'returns'],
    ['How many days do I have to return an unopened blender?', 'returns'],
    ['The mug arrived in pieces. I’d like a replacement.', 'returns'],

    ['The sign-in screen keeps rejecting my password.', 'access'],
    ['I changed phones and now I can’t get past two-step verification.', 'access'],
    ['Every time I try to log in, I get sent back to the login page.', 'access'],
    ['Please unlock my account after too many failed attempts.', 'access'],

    ['Do you carry these boots in half sizes?', 'oos'],
    ['Can I get a gift box and a handwritten note with my order?', 'oos'],
    ['How do I unsubscribe from the weekly deals email?', 'oos'],
    ['Is the shop open for late shoppers on Fridays?', 'oos'],
    ['When will the blue jacket be back in stock?', 'oos'],
    ['Where can I apply for a job as a delivery driver?', 'oos'],
    ['What’s the return on a one-year savings bond?', 'oos'],
    ['Can the blender jar go in the dishwasher?', 'oos']
  ],
  travel:[
    ['Has the afternoon flight from Lisbon landed in Dublin yet?', 'flight_status'],
    ['Is the 6 a.m. departure to Seattle still on schedule?', 'flight_status'],

    ['How many miles separate the ferry terminal and the old town?', 'distance'],
    ['Roughly how long is the drive from Denver to Boulder?', 'distance'],

    ['The carousel stopped and my checked suitcase never showed up.', 'lost_luggage'],
    ['The airline misplaced my duffel on the way to Oslo. Who can trace it?', 'lost_luggage'],

    ['Does a laptop bag count toward my carry-on allowance?', 'carry_on'],
    ['What size backpack am I allowed to bring into the cabin?', 'carry_on'],

    ['Reserve a double room in Kyoto for two nights starting May 8.', 'book_hotel'],
    ['Find me a hotel with a vacancy near the marina this weekend.', 'book_hotel'],

    ['Which turns should I take to reach the stadium from city hall?', 'directions'],
    ['Give me walking directions from the cathedral to the riverfront.', 'directions'],

    ['Find a one-way airfare to Austin from Boston for next Tuesday.', 'book_flight'],
    ['I need two nonstop plane tickets from Rome to Athens in June.', 'book_flight'],

    ['Can I rent a station wagon in Edinburgh for the weekend?', 'car_rental'],
    ['Arrange a rental van for six passengers at the Phoenix airport.', 'car_rental'],

    ['Can I order a vegetarian meal on my flight?', 'oos'],
    ['How much will the airline charge to check a second suitcase?', 'oos'],
    ['What time is breakfast served at my hotel?', 'oos'],
    ['Please reserve two seats on the overnight train to Paris.', 'oos'],
    ['Do I need a tourist visa for a week in Vietnam?', 'oos'],
    ['Change the name printed on my boarding pass.', 'oos'],
    ['What’s the local time in Buenos Aires?', 'oos'],
    ['Book a table near the airport for a party of five.', 'oos']
  ],
  places:[
    ['Save us a table for three at a seafood restaurant this evening.', 'BookRestaurant'],
    ['Can you make a lunch reservation at the bistro by the station?', 'BookRestaurant'],
    ['Book dinner for two at a quiet Italian place in Soho on Friday.', 'BookRestaurant'],

    ['Show me the walking route from the pier to the botanical gardens.', 'GetDirections'],
    ['Which bus do I take from the library to the science museum?', 'GetDirections'],
    ['Guide me to the south entrance of the convention center by car.', 'GetDirections'],

    ['What time does the Louvre close on Wednesdays?', 'GetPlaceDetails'],
    ['Do you have a phone number for the Seattle Aquarium?', 'GetPlaceDetails'],
    ['Does the Denver Art Museum have wheelchair access?', 'GetPlaceDetails'],

    ['Will I need an umbrella in Taipei tomorrow morning?', 'GetWeather'],
    ['How cold will it get in Helsinki overnight?', 'GetWeather'],
    ['Check the wind forecast for the coast near Galway this Saturday.', 'GetWeather'],

    ['Find a pharmacy near the train station that’s open late.', 'SearchPlace'],
    ['Where’s the nearest public drinking fountain?', 'SearchPlace'],
    ['List coffee shops with outdoor seating in downtown Portland.', 'SearchPlace'],
    ['Are there any bike repair shops within a mile of here?', 'SearchPlace'],

    ['Is traffic backed up on the bridge right now?', 'oos'],
    ['Reserve a hotel room overlooking the harbor for Saturday.', 'oos'],
    ['Set an alarm for half an hour before dinner.', 'oos'],
    ['How much does a monthly bus pass cost in this city?', 'oos'],
    ['Play the sound of rain for twenty minutes.', 'oos'],
    ['Order two veggie pizzas for delivery from the corner restaurant.', 'oos'],
    ['Convert 18 degrees Celsius to Fahrenheit.', 'oos'],
    ['Buy two tickets for the museum’s evening lecture.', 'oos']
  ],
  card:[
    ['The expiry date on my debit card is next month. Will you renew it automatically?', 'card_about_to_expire'],
    ['My card is valid for only another week. Should I request a replacement now?', 'card_about_to_expire'],
    ['What happens when my physical card expires at the end of June?', 'card_about_to_expire'],
    ['How soon before my card runs out can I apply for its renewal?', 'card_about_to_expire'],

    ['Can I pay with this card at shops in South Korea?', 'card_acceptance'],
    ['Which grocery chains accept your debit card?', 'card_acceptance'],
    ['Do online merchants take this type of card?', 'card_acceptance'],
    ['Will I be able to use the card at restaurants abroad?', 'card_acceptance'],

    ['It’s been twelve days since I ordered my card and the mailbox is still empty.', 'card_arrival'],
    ['Can I track the envelope containing my new bank card?', 'card_arrival'],
    ['When should I expect the physical card to arrive at my door?', 'card_arrival'],
    ['My replacement debit card is a week past its delivery date.', 'card_arrival'],

    ['How do I link the plastic card I just received to my account?', 'card_linking'],
    ['My new debit card is here. Where in the app do I add it?', 'card_linking'],
    ['The app gives me an error when I try to connect my card to my profile.', 'card_linking'],
    ['Can I associate a second physical card with the same account?', 'card_linking'],

    ['I’ve misplaced my bank card. Freeze it immediately.', 'oos'],
    ['Where can I change the PIN for my debit card?', 'oos'],
    ['There’s a card payment on my statement that I don’t recognize.', 'oos'],
    ['What exchange rate applies when I pay in euros?', 'oos'],
    ['Do you charge a fee for cash withdrawals abroad?', 'oos'],
    ['How do I cancel a scheduled bank transfer?', 'oos'],
    ['Can I raise the daily spending limit on my card?', 'oos'],
    ['The verification code for signing in to the app has expired.', 'oos']
  ]
}
