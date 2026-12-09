import Header from "@/components/Header";
import Image from "next/image";

export const dynamic = "force-dynamic";

// End-of-year break for Monday classes and Thursday practices.
// Last Monday class 14 Dec 2026, last Thursday practice 17 Dec 2026, classes restart Mon 11 Jan 2027.
const BREAK_START = new Date(2026, 11, 18); // first day with no Mon/Thu sessions
const BREAK_END = new Date(2027, 0, 11); // classes restart

// Special all-level class with Kristen Wallace on Mon 14 Dec 2026 (subsidised by WCS Cape Town).
// Shown until the end of 14 Dec.
const KRISTEN_CLASS_END = new Date(2026, 11, 15);

function getNextOccurrence(targetDay: number, skipBreak = false): string {
  const now = new Date();
  const dayOfWeek = now.getDay();
  const daysUntil = (targetDay - dayOfWeek + 7) % 7;
  const next = new Date(now);
  next.setDate(now.getDate() + daysUntil);
  next.setHours(0, 0, 0, 0);
  if (skipBreak && next >= BREAK_START && next < BREAK_END) {
    const resume = new Date(BREAK_END);
    resume.setDate(resume.getDate() + ((targetDay - resume.getDay() + 7) % 7));
    return resume.toLocaleDateString("en-GB", { day: "numeric", month: "long" });
  }
  if (dayOfWeek === targetDay) return "Tonight!";
  return next.toLocaleDateString("en-GB", { day: "numeric", month: "long" });
}

export default function WhatsOn() {
  const today = new Date();
  const BEFORE_BREAK = today < BREAK_START; // small note under Upcoming Events
  const ON_BREAK = today >= BREAK_START && today < BREAK_END; // "we're on break" banner at the top
  const SHOW_KRISTEN_CLASS = today < KRISTEN_CLASS_END;
  const nextMonday = getNextOccurrence(1, true);
  const nextWednesday = getNextOccurrence(3);
  const nextThursday = getNextOccurrence(4, true);
  return (
    <>
      <Header />
      <main>
        {/* Hero */}
        <section className="px-[5%] py-[40px] bg-cloud-dancer">
          <div className="max-w-[900px] mx-auto text-center">
            <h1 className="font-spartan font-semibold text-[36px] md:text-[52px] mb-4">
              What&apos;s On
            </h1>
            <p className="text-lg md:text-xl text-text-dark/80">
              West Coast Swing classes and socials
            </p>
            <div className="flex items-center justify-center gap-3 mt-3 text-sm text-text-dark/60">
              <span>Contact us for more info:</span>
              <a href="https://www.facebook.com/wcscapetown" target="_blank" rel="noopener noreferrer" className="text-pink-accent hover:opacity-70 transition-opacity" aria-label="Facebook">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" className="fill-pink-accent">
                  <path d="M12 2.04C6.5 2.04 2 6.53 2 12.06C2 17.06 5.66 21.21 10.44 21.96V14.96H7.9V12.06H10.44V9.85C10.44 7.34 11.93 5.96 14.22 5.96C15.31 5.96 16.45 6.15 16.45 6.15V8.62H15.19C13.95 8.62 13.56 9.39 13.56 10.18V12.06H16.34L15.89 14.96H13.56V21.96A10 10 0 0 0 22 12.06C22 6.53 17.5 2.04 12 2.04Z" />
                </svg>
              </a>
              <a href="https://www.instagram.com/wcscapetown" target="_blank" rel="noopener noreferrer" className="text-pink-accent hover:opacity-70 transition-opacity" aria-label="Instagram">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" className="fill-pink-accent">
                  <path d="M7.8 2h8.4C19.4 2 22 4.6 22 7.8v8.4a5.8 5.8 0 0 1-5.8 5.8H7.8C4.6 22 2 19.4 2 16.2V7.8A5.8 5.8 0 0 1 7.8 2m-.2 2A3.6 3.6 0 0 0 4 7.6v8.8C4 18.39 5.61 20 7.6 20h8.8a3.6 3.6 0 0 0 3.6-3.6V7.6C20 5.61 18.39 4 16.4 4H7.6m9.65 1.5a1.25 1.25 0 0 1 1.25 1.25A1.25 1.25 0 0 1 17.25 8 1.25 1.25 0 0 1 16 6.75a1.25 1.25 0 0 1 1.25-1.25M12 7a5 5 0 0 1 5 5 5 5 0 0 1-5 5 5 5 0 0 1-5-5 5 5 0 0 1 5-5m0 2a3 3 0 0 0-3 3 3 3 0 0 0 3 3 3 3 0 0 0 3-3 3 3 0 0 0-3-3z" />
                </svg>
              </a>
              <a href="mailto:hello@wcscapetown.co.za" className="text-pink-accent hover:underline text-sm">hello@wcscapetown.co.za</a>
            </div>
          </div>
        </section>

        {/* Quick Overview */}
        <section className="px-[5%] py-[40px] bg-white">
          <div className="max-w-[1100px] mx-auto">
            {ON_BREAK && (
            <div className="max-w-3xl mx-auto mb-8 rounded-xl border-2 border-yellow-accent/50 bg-yellow-accent/10 px-5 py-4 text-center">
              <p className="font-semibold mb-1">🎄 We&apos;re on our end of year break</p>
              <p className="text-sm text-text-dark/80">
                Monday classes and Thursday practices are taking a break over the holidays.
                Classes start again on <span className="font-semibold">Monday 11 January 2027</span>. See you on the dance floor!
              </p>
            </div>
            )}
            <h2 className="font-spartan font-semibold text-2xl text-center mb-8">Regular Events</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-12">
              {/* Monday Classes */}
              <a href="#monday-classes" className="group border-2 border-yellow-accent/30 hover:border-yellow-accent rounded-xl p-6 text-center transition-all hover:shadow-lg">
                <div className="inline-block bg-yellow-accent text-text-dark px-4 py-2 rounded-full font-semibold text-xs mb-3">
                  EVERY MONDAY
                </div>
                <h3 className="font-spartan font-semibold text-lg mb-2">Level 1 & 2 Classes & Social</h3>
                <p className="text-sm text-text-dark/70 mb-1">7-10 PM</p>
                <p className="text-sm text-text-dark/70">Havana Nights, Plumstead</p>
                <p className="text-xs mt-2 font-semibold text-yellow-accent">
                  {nextMonday === "Tonight!" ? "🎉 Tonight!" : `Next class: ${nextMonday}`}
                </p>
                {BEFORE_BREAK && (
                  <p className="text-xs italic mt-1 text-text-dark/60">
                    {SHOW_KRISTEN_CLASS ? "Last class for the year: 14 Dec · taught by Kristen Wallace" : "Last class for the year: 14 Dec"}
                  </p>
                )}
              </a>
              
              {/* Thursday Practice Session */}
              <a href="#practice-session" className="group border-2 border-purple-accent/30 hover:border-purple-accent rounded-xl p-6 text-center transition-all hover:shadow-lg">
                <div className="inline-block bg-purple-accent text-white px-4 py-2 rounded-full font-semibold text-xs mb-3">
                  EVERY THURSDAY
                </div>
                <h3 className="font-spartan font-semibold text-lg mb-2">WCS Practice Session</h3>
                <p className="text-sm text-text-dark/70 mb-1">7:45–9:30 PM</p>
                <p className="text-sm text-text-dark/70">Pinelands North Primary School</p>
                <p className="text-xs mt-2 font-semibold text-purple-accent">
                  {nextThursday === "Tonight!" ? "🎉 Tonight!" : `Next: ${nextThursday}`}
                </p>
                <p className="text-xs italic mt-1 text-text-dark/60">
                  {BEFORE_BREAK ? "Open practice session · last one for the year: 17 Dec" : "Open practice session"}
                </p>
              </a>

              {/* Wednesday Down to Earth Market */}
              <a href="#down-to-earth" className="group border-2 border-text-dark/20 hover:border-text-dark/40 rounded-xl p-6 text-center transition-all hover:shadow-lg">
                <div className="inline-block bg-text-dark/10 text-text-dark px-4 py-2 rounded-full font-semibold text-xs mb-3">
                  EVERY WEDNESDAY
                </div>
                <h3 className="font-spartan font-semibold text-lg mb-2">Casual Dancing</h3>
                <p className="text-sm text-text-dark/70 mb-1">6-8 PM</p>
                <p className="text-sm text-text-dark/70">Down to Earth Market</p>
                <p className="text-xs mt-2 font-semibold text-text-dark/50">
                  {nextWednesday === "Tonight!" ? "🎉 Tonight!" : `Next: ${nextWednesday}`}
                </p>
                <p className="text-xs italic mt-1 text-text-dark/60">Informal hangout</p>
              </a>

              {/* Monthly Social */}
              <a href="#monthly-social" className="group border-2 border-pink-accent/30 hover:border-pink-accent rounded-xl p-6 text-center transition-all hover:shadow-lg">
                <div className="inline-block bg-pink-accent text-white px-4 py-2 rounded-full font-semibold text-xs mb-3">
                  MONTHLY SOCIAL
                </div>
                <h3 className="font-spartan font-semibold text-lg mb-2">WCS Social</h3>
                <p className="text-sm text-text-dark/70 mb-1">Scout Hall, Claremont</p>
                <p className="text-xs mt-2 font-semibold text-pink-accent">Next: Fri 18 December · 🎄 Festive Season Social</p>
              </a>
            </div>

            <h2 className="font-spartan font-semibold text-2xl text-center mb-8">Upcoming Events</h2>
            <div className="grid grid-cols-1 gap-6 justify-items-center">
              {/* Kristen Wallace all-level Monday class - 14 December */}
              {SHOW_KRISTEN_CLASS && (
              <a
                href="#monday-classes"
                className="group rounded-2xl transition-all hover:shadow-xl w-full max-w-3xl border-2 border-yellow-accent/60 bg-yellow-accent/10 p-6 md:p-8"
              >
                <div className="inline-block bg-yellow-accent text-text-dark px-4 py-1.5 rounded-full font-semibold text-xs mb-4">
                  SPECIAL MONDAY CLASS · MON 14 DEC
                </div>
                <h3 className="font-spartan font-semibold text-2xl mb-1">All-Level Class with Kristen Wallace</h3>
                <p className="text-sm text-text-dark/60 mb-3">
                  Our last Monday class of the year, taught by international instructor Kristen Wallace
                </p>
                <div className="space-y-1 text-sm text-text-dark/80 mb-4">
                  <p><span className="font-semibold">📅 When:</span> Monday 14 December · 7:30–8:30 PM, followed by our social</p>
                  <p><span className="font-semibold">📍 Where:</span> Havana Nights, Plumstead</p>
                  <p><span className="font-semibold">💰 Cost:</span> R100 per person (class &amp; social), our usual Monday price</p>
                  <p><span className="font-semibold">🌟 Level:</span> All levels welcome, including newcomers</p>
                </div>
                <div className="rounded-lg bg-white/70 px-4 py-3 text-sm text-text-dark/80">
                  <p className="font-semibold mb-1">💛 Our way of giving back</p>
                  <p>
                    West Coast Swing Cape Town is subsidising this class so that everyone in our community can learn from an
                    international instructor at our normal local price. We&apos;re covering the difference ourselves as a thank
                    you to the community that keeps us dancing all year.
                  </p>
                </div>
              </a>
              )}

              {/* Kristen Wallace Intensive - 16 December */}
              <a
                href="/kristen-intensive"
                className="group rounded-2xl overflow-hidden transition-all hover:shadow-xl w-full max-w-3xl border-2 flex flex-col-reverse md:flex-row"
                style={{ borderColor: 'rgba(28,138,209,0.4)', backgroundColor: 'rgba(28,138,209,0.04)' }}
              >
                <div className="flex-1 p-6 md:p-8 flex flex-col justify-center">
                  <div className="inline-block text-white px-4 py-1.5 rounded-full font-semibold text-xs mb-4 self-start" style={{ backgroundColor: '#1C8AD1' }}>
                    INTERNATIONAL INTENSIVE · WED 16 DEC
                  </div>
                  <h3 className="font-spartan font-semibold text-2xl mb-1">Kristen Wallace Intensive</h3>
                  <p className="text-sm text-text-dark/60 mb-3">A 2-hour West Coast Swing intensive</p>
                  <div className="space-y-1 text-sm text-text-dark/80 mb-4">
                    <p><span className="font-semibold">📅 When:</span> Wednesday 16 December · 3–5 PM</p>
                    <p><span className="font-semibold">📍 Where:</span> Pinelands North Primary School</p>
                    <p><span className="font-semibold">💰 Cost:</span> R250 per person</p>
                  </div>
                  <span className="inline-block self-start text-white text-sm font-semibold px-5 py-2 rounded-lg group-hover:-translate-y-0.5 transition-transform" style={{ backgroundColor: '#1C8AD1' }}>
                    Book now →
                  </span>
                </div>
                <div className="relative shrink-0 h-[220px] md:h-auto md:w-[260px] overflow-hidden">
                  <Image
                    src="/images/kristen_intensive.JPEG"
                    alt="Kristen Wallace dancing West Coast Swing"
                    fill
                    sizes="(max-width: 768px) 100vw, 260px"
                    className="object-cover object-[45%_25%]"
                  />
                </div>
              </a>
            </div>
            {BEFORE_BREAK && (
              <p className="max-w-3xl mx-auto mt-8 text-center text-sm text-text-dark/60">
                🎄 <span className="font-semibold">End of year break:</span> our last Monday class is on 14 December and our last
                Thursday practice is on 17 December. Classes start again on Monday 11 January 2027.
              </p>
            )}
          </div>
        </section>


        {/* Monday Classes - Full Details */}
        <section 
          id="monday-classes"
          className="px-[5%] py-[50px]"
          style={{
            background: "linear-gradient(135deg, rgba(255, 209, 23, 0.15), rgba(255, 209, 23, 0.05))",
          }}
        >
          <div className="max-w-[900px] mx-auto">
            <h2 className="font-spartan font-semibold text-[28px] md:text-[36px] text-center mb-6">
              Monday Classes & Social
            </h2>

            {SHOW_KRISTEN_CLASS && (
              <div className="max-w-3xl mx-auto mb-8 rounded-xl border-2 border-yellow-accent/60 bg-white/70 px-5 py-4 text-center">
                <p className="font-semibold mb-1">✨ Special schedule on Monday 14 December</p>
                <p className="text-sm text-text-dark/80">
                  Instead of our usual classes, Kristen Wallace will teach one <span className="font-semibold">all-level class from 7:30 to 8:30 PM</span>,
                  followed by the social. It&apos;s still <span className="font-semibold">R100</span>: West Coast Swing Cape Town is subsidising
                  the class as our way of giving back to the community, so you can learn from an international instructor at local cost.
                </p>
              </div>
            )}

            <div className="grid md:grid-cols-2 gap-8">
              {/* Left Column - Class Flow */}
              <div>
                <h3 className="font-spartan font-semibold text-xl mb-4">Class Flow</h3>
                <div className="space-y-3">
                  <div className="bg-white/60 rounded-lg p-4">
                    <p className="font-semibold">Level 2 Class</p>
                    <p className="text-sm text-text-dark/70">7:00 – 7:45 PM (teacher approval)</p>
                  </div>
                  <div className="bg-white/60 rounded-lg p-4">
                    <p className="font-semibold">Newcomers Class</p>
                    <p className="text-sm text-text-dark/70">7:45 – 8:30 PM (never danced WCS? start here)</p>
                  </div>
                  <div className="bg-white/60 rounded-lg p-4">
                    <p className="font-semibold">Level 1 Class</p>
                    <p className="text-sm text-text-dark/70">7:45 – 8:30 PM (all welcome)</p>
                  </div>
                  <div className="bg-white/60 rounded-lg p-4">
                    <p className="font-semibold">Level 2 Practice</p>
                    <p className="text-sm text-text-dark/70">7:45 – 8:30 PM</p>
                  </div>
                  <div className="bg-white/60 rounded-lg p-4">
                    <p className="font-semibold">Social Dance</p>
                    <p className="text-sm text-text-dark/70">8:30 – 10:00 PM (all welcome)</p>
                  </div>
                </div>
              </div>

              {/* Right Column - Details */}
              <div>
                <h3 className="font-spartan font-semibold text-xl mb-4">Details</h3>
                <div className="space-y-4 text-base md:text-lg">
                  <div className="bg-yellow-accent/20 rounded-lg p-4">
                    <p className="font-semibold text-sm mb-1">🌟 Newcomers welcome</p>
                    <p className="text-sm text-text-dark/80">Never danced WCS before? Join us from 7:45 PM for a dedicated newcomers class — no partner or experience needed.</p>
                  </div>
                  <div>
                    <p className="font-semibold mb-1">📅 When</p>
                    <p>Every Monday</p>
                  </div>
                  <div>
                    <p className="font-semibold mb-1">🕖 Time</p>
                    <p>7:00 – 10:00 PM</p>
                  </div>
                  <div>
                    <p className="font-semibold mb-1">📍 Where</p>
                    <p>
                      <a href="https://maps.app.goo.gl/oApU2JvkK5qfYbCi7" target="_blank" rel="noopener noreferrer" className="text-pink-accent hover:text-yellow-accent underline">
                        Havana Nights
                      </a>
                      <br />Plumstead, Cape Town
                    </p>
                  </div>
                  <div>
                    <p className="font-semibold mb-1">💰 Cost</p>
                    <div className="text-sm md:text-base space-y-1">
                      <p>R100 per person (class & social)</p>
                      <p className="text-text-dark/70 italic">R300 for the month (Mondays only)</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>

          </div>
        </section>

        {/* Down to Earth Market - Full Details */}
        <section 
          id="down-to-earth"
          className="px-[5%] py-[50px]"
          style={{
            background: "linear-gradient(135deg, rgba(40, 39, 35, 0.08), rgba(40, 39, 35, 0.03))",
          }}
        >
          <div className="max-w-[900px] mx-auto">
            <h2 className="font-spartan font-semibold text-[28px] md:text-[36px] text-center mb-6">
              Down to Earth Market
            </h2>
            
            <p className="text-lg md:text-xl text-center mb-8 max-w-[700px] mx-auto">
              Join local westies for a casual evening of dancing to live music. Not an official WCS event, but a WCS-friendly space where we gather to dance.
            </p>

            <div className="grid md:grid-cols-2 gap-8">
              {/* Left Column - About */}
              <div>
                <h3 className="font-spartan font-semibold text-xl mb-4">What to Expect</h3>
                <div className="space-y-4 text-base md:text-lg">
                  <div className="bg-white/60 rounded-lg p-4">
                    <p className="font-semibold mb-2">🎵 Live Music</p>
                    <p className="text-sm text-text-dark/70">Enjoy local musicians performing from 6-8 PM</p>
                  </div>
                  <div className="bg-white/60 rounded-lg p-4">
                    <p className="font-semibold mb-2">💃 Small Dance Floor</p>
                    <p className="text-sm text-text-dark/70">Dance WCS to the live music when suitable</p>
                  </div>
                  <div className="bg-white/60 rounded-lg p-4">
                    <p className="font-semibold mb-2">🎶 WCS Playlist</p>
                    <p className="text-sm text-text-dark/70">We plug in our playlist during breaks between sets</p>
                  </div>
                  <div className="bg-white/60 rounded-lg p-4">
                    <p className="font-semibold mb-2">🍽️ Market Vibe</p>
                    <p className="text-sm text-text-dark/70">Casual atmosphere with food and drinks available</p>
                  </div>
                </div>
              </div>

              {/* Right Column - Details */}
              <div>
                <h3 className="font-spartan font-semibold text-xl mb-4">Details</h3>
                <div className="space-y-4 text-base md:text-lg">
                  <div>
                    <p className="font-semibold mb-1">📅 When</p>
                    <p>Every Wednesday</p>
                  </div>
                  <div>
                    <p className="font-semibold mb-1">🕕 Time</p>
                    <p>6:00 – 8:00 PM</p>
                  </div>
                  <div>
                    <p className="font-semibold mb-1">📍 Where</p>
                    <p>
                      <a href="https://maps.app.goo.gl/nWBS1Xv6wgKoFF5G9" target="_blank" rel="noopener noreferrer" className="text-pink-accent hover:text-yellow-accent underline">
                        Down to Earth Market
                      </a>
                      <br />Timour Hall, Constantia<br />Cape Town
                    </p>
                    <p className="text-sm text-text-dark/70 mt-2">
                      <a href="https://www.facebook.com/p/Down-to-EARTH-market-61566541304925/" target="_blank" rel="noopener noreferrer" className="text-text-dark/60 hover:text-pink-accent underline">
                        Facebook Page
                      </a>
                    </p>
                  </div>
                  <div>
                    <p className="font-semibold mb-1">💰 Cost</p>
                    <p>Free entry to market</p>
                    <p className="text-sm text-text-dark/70 italic">Support the market by purchasing from vendors</p>
                  </div>
                </div>
                
                <div className="mt-6 p-4 bg-text-dark/5 rounded-lg">
                  <p className="text-sm text-text-dark/80 italic">
                    💡 This is a community market with live music, not a dedicated WCS event. Come hang out, enjoy the vibe, and dance when the music allows!
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Thursday Practice Session - Full Details */}
        <section
          id="practice-session"
          className="px-[5%] py-[50px]"
          style={{
            background: "linear-gradient(135deg, rgba(103, 72, 217, 0.12), rgba(103, 72, 217, 0.04))",
          }}
        >
          <div className="max-w-[900px] mx-auto">
            <h2 className="font-spartan font-semibold text-[28px] md:text-[36px] text-center mb-6">
              WCS Practice Session
            </h2>

            <div className="bg-white/70 rounded-xl p-6 md:p-8 mb-8 text-center">
              <p className="text-lg md:text-xl font-semibold mb-2">A friendly space to practise your West Coast Swing</p>
              <p className="text-base md:text-lg text-text-dark/80">
                Bring something you&apos;d like to work on and dance it with different partners.
                Not sure what to practise? Try what we did in class on Monday :)
              </p>
            </div>

            <div className="grid md:grid-cols-2 gap-8">
              <div>
                <h3 className="font-spartan font-semibold text-xl mb-4">What to Expect</h3>
                <div className="space-y-3">
                  <div className="bg-white/60 rounded-lg p-4">
                    <p className="font-semibold">Pair up and share</p>
                    <p className="text-sm text-text-dark/70">Tell your partner what you&apos;re practising, then dance it to one song</p>
                  </div>
                  <div className="bg-white/60 rounded-lg p-4">
                    <p className="font-semibold">Chat, then go again</p>
                    <p className="text-sm text-text-dark/70">A minute without music to talk it through, then another song. Then we swap partners</p>
                  </div>
                  <div className="bg-white/60 rounded-lg p-4">
                    <p className="font-semibold">Sometimes a theme</p>
                    <p className="text-sm text-text-dark/70">Some Thursdays we pick a theme for the first half and practise it together</p>
                  </div>
                </div>
              </div>

              <div>
                <h3 className="font-spartan font-semibold text-xl mb-4">Details</h3>
                <div className="space-y-4 text-base md:text-lg">
                  <div>
                    <p className="font-semibold mb-1">📅 When</p>
                    <p>Every Thursday · 7:45–9:30 PM</p>
                  </div>
                  <div>
                    <p className="font-semibold mb-1">📍 Where</p>
                    <p>Pinelands North Primary School<br />Pinelands, Cape Town</p>
                  </div>
                  <div>
                    <p className="font-semibold mb-1">💰 Cost</p>
                    <p>R50 per person · everyone in our community is welcome</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Monthly Social - Full Details */}
        <section 
          id="monthly-social"
          className="px-[5%] py-[50px]"
          style={{
            background: "linear-gradient(135deg, rgba(219, 64, 156, 0.15), rgba(219, 64, 156, 0.05))",
          }}
        >
          <div className="max-w-[900px] mx-auto">
            <h2 className="font-spartan font-semibold text-[28px] md:text-[36px] text-center mb-6">
              WCS Social
            </h2>

            <div className="bg-pink-accent/20 border-2 border-pink-accent rounded-xl p-6 md:p-8 mb-8 text-center">
              <p className="text-lg md:text-xl font-semibold mb-1">🎄 Next: Friday 18 December · Festive Season Social</p>
              <p className="text-base md:text-lg">Our festive end-of-year social · 🎓 Taster class at 8 PM · Social dancing to follow</p>
            </div>

            <div className="grid md:grid-cols-2 gap-8">
              {/* Left Column - What to expect */}
              <div>
                <h3 className="font-spartan font-semibold text-xl mb-4">What to Expect</h3>
                <div className="space-y-3">
                  <div className="bg-white/60 rounded-lg p-4">
                    <p className="font-semibold">Taster Class</p>
                    <p className="text-sm text-text-dark/70">A short intro class — perfect for newcomers</p>
                  </div>
                  <div className="bg-white/60 rounded-lg p-4">
                    <p className="font-semibold">Social Dancing</p>
                    <p className="text-sm text-text-dark/70">An open social evening of West Coast Swing</p>
                  </div>
                  <div className="bg-white/60 rounded-lg p-4">
                    <p className="font-semibold">All Welcome</p>
                    <p className="text-sm text-text-dark/70">No partner needed, all levels welcome</p>
                  </div>
                </div>
              </div>

              {/* Right Column - Usual details */}
              <div>
                <h3 className="font-spartan font-semibold text-xl mb-4">Usual Details</h3>
                <div className="space-y-4 text-base md:text-lg">
                  <div>
                    <p className="font-semibold mb-1">💰 Cost</p>
                    <p>R50 per person</p>
                  </div>
                  <div>
                    <p className="font-semibold mb-1">📍 Venue</p>
                    <p>
                      <a href="https://maps.app.goo.gl/JVyfLAohdRTqQvcg8" target="_blank" rel="noopener noreferrer" className="text-pink-accent hover:text-yellow-accent underline">
                        Scout Hall
                      </a>
                      <br />17 Bowwood Rd, Claremont<br />Cape Town
                    </p>
                  </div>
                  <div>
                    <p className="font-semibold mb-1">🏎️ Parking</p>
                    <p className="text-sm text-text-dark/80">
                      Scout Hall is on the corner of Bowwood and Thelma.{" "}
                      <a href="https://maps.app.goo.gl/dW2qw4e79TymZuzU9" target="_blank" rel="noopener noreferrer" className="text-pink-accent hover:text-yellow-accent underline">Parking</a>{" "}is in Thelma, just after the building before the tennis courts. Look for a wired gate with a small purple sign: &quot;SCOUTS - Scout Hall Parking only&quot;.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Class Levels Explanation */}
        <section id="class-levels" className="px-[5%] py-[50px] bg-white">
          <div className="max-w-[900px] mx-auto">
            <h2 className="font-spartan font-semibold text-[28px] md:text-[36px] text-center mb-8">
              Understanding Class Levels
            </h2>
            
            <div className="grid md:grid-cols-3 gap-8">
              {/* Newcomer */}
              <div className="bg-cloud-dancer rounded-xl p-6 md:p-8">
                <h3 className="font-spartan font-semibold text-2xl mb-4 text-pink-accent">Newcomer</h3>
                <p className="text-base md:text-lg mb-4">
                  New to WCS, haven&apos;t learnt the basics yet.
                </p>
              </div>
              {/* Level 1 */}
              <div className="bg-cloud-dancer rounded-xl p-6 md:p-8">
                <h3 className="font-spartan font-semibold text-2xl mb-4 text-purple-accent">Level 1</h3>
                <p className="text-base md:text-lg mb-4">
                      You know the basics of West Coast Swing, but you still don&apos;t feel confident when social dancing. In addition to improving your basics, you want to learn the West Coast Swing fundamentals and be able to dance with any partner.
                </p>
                <p className="text-sm text-text-dark/70 italic">
                  For dancers who already know the basics and want stronger social confidence.
                </p>
              </div>

              {/* Level 2 */}
              <div className="bg-cloud-dancer rounded-xl p-6 md:p-8">
                <h3 className="font-spartan font-semibold text-2xl mb-4 text-yellow-accent">Level 2</h3>
                <p className="text-base md:text-lg mb-4">
                  You are not afraid of any tempos. You can social dance with partners of different levels (beginners to advanced) without any problem. Your interest is in trying to find your own style, as well as to start being more musical, not only using the beat of the music, but every bit of its accents. You want to learn new variations, as well as new moves.
                </p>
                <div className="bg-yellow-accent/20 rounded-lg p-4 mb-4">
                  <p className="font-semibold text-sm mb-2">✓ Teacher Approval Required</p>
                  <p className="text-sm text-text-dark/80">
                    You must be comfortable dancing the 5 basics and understand key concepts below.
                  </p>
                </div>
                <details className="text-sm">
                  <summary className="font-semibold cursor-pointer hover:text-yellow-accent transition-colors mb-2">
                    Level 2 Entry Requirements
                  </summary>
                  <div className="mt-3 space-y-3 text-text-dark/80">
                    <div>
                      <p className="font-semibold mb-1">Core Basics (comfortable execution):</p>
                      <ul className="list-disc list-inside space-y-1 ml-2">
                        <li>Sugar push</li>
                        <li>Left side pass</li>
                        <li>Underarm turn</li>
                        <li>Sugar tuck</li>
                        <li>Basic whip</li>
                      </ul>
                    </div>
                    <div>
                      <p className="font-semibold mb-1">Fundamental Concepts (understanding & practicing):</p>
                      <ul className="list-disc list-inside space-y-1 ml-2">
                        <li>Linear redirections through push, tuck or cut-off</li>
                        <li>Rotational redirect through roll-in-roll-out type patterns</li>
                        <li>Technique to prep for a travelling turn (e.g. inside roll)</li>
                        <li>Dancing in closed position</li>
                        <li>Elasticity</li>
                        <li>Leading with body-leads, not forceful arm leads</li>
                        <li>Followers don&apos;t anticipate the lead, and find resistance away before moving</li>
                        <li>Followers keep linear and rotational momentum while leads &quot;direct, guide and catch&quot;</li>
                      </ul>
                    </div>
                  </div>
                </details>
              </div>
            </div>
          </div>
        </section>
      </main>
    </>
  );
}
