// SPDX-License-Identifier: MIT
// Tiny fictional conversations show the shape of an answer and a case
// with no evidence. Only the actual passage is eligible for copying.
import {chatPrompt} from './field-lessons.mjs'
import {readingRequest} from './reading.mjs'
import {guessLanguage} from './output-language.mjs'
const examples={
 id:[
  ['Kapan stasiun ini dibuka?','Stasiun di tepi danau dibuka pada 21 April 1938 dan diperluas pada 1960.','21 April 1938'],
  ['Siapa penulis buku Jalan Biru?','Jalan Biru adalah sebuah buku karya Tia Mahesa. Buku ini diterbitkan di kota asalnya.','Tia Mahesa'],
  ['Berapa halaman buku ini?','Buku ini membahas kehidupan di pesisir. Buku ini pertama kali diterbitkan pada tahun 1978.','∅']
 ],
 ko:[
  ['호숫가 역의 개업일은 언제인가요?','호숫가 역은 1938년 4월 21일에 문을 열었고 1960년에 확장되었다.','1938년 4월 21일'],
  ['파란 길은 누가 썼나요?','파란 길은 작가 장나라미가 쓴 소설이다. 처음 출판된 곳은 작가의 고향이었다.','장나라미'],
  ['책의 총 페이지 수는 얼마인가요?','이 책은 해변에서의 삶을 다룬 소설이다. 1978년에 처음 출판되었다.','∅']
 ],
 en:[
  ['Which book was published earlier, Beacon or Wind?','Beacon — Beacon is a novel published in 1986.\nWind — Wind was published in 1979.','Wind'],
  ['Where was the author of Chimes born?','Chimes — Chimes was written by Ana Vine.\nAna Vine — Ana Vine was born in Star Bay.','Star Bay'],
  ['How many pages does the book have?','This novel describes life on the coast. It was first published in 1978.','∅']
 ]
}


export function passageQuery(pack,question,passage){
  const body=chatPrompt(pack,'reading',readingRequest(question,passage))
  const lang=guessLanguage(question)||guessLanguage(passage)||'en'
  const demos=examples[lang]||[]
  const first=body.indexOf('<|im_start|>user\n')
  if(first<0)throw Error('Missing chat template.')
  let context=''
  for(const [q,p,a] of demos){
    const pair='<|im_start|>user\n'+readingRequest(q,p)+'<|im_end|>\n<|im_start|>assistant\n'+a+'<|im_end|>\n'
    if(body.length+context.length+pair.length>4096)break
    context+=pair
  }
  return {passage,prompt:body.slice(0,first)+context+body.slice(first)}
}
