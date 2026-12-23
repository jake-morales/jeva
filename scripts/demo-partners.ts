// The bulk of the demo: 136 made-up partners and about three quarters of history each, which
// bring the 14 hand-written ones in seed-demo.ts to 150 partners in 20 countries.
//
// Nothing here touches Supabase. The same data comes out every run (dates are relative to
// today), because the randomness is seeded. Report outcomes are simulated step by step up to
// now, so recent reports are naturally still waiting or in review.
//
// Names pair a real region with an invented organization. They are fictional; any
// resemblance to real organizations is unintended.

import type { Database } from '../src/types/database.ts'

type Enums = Database['public']['Enums']
type Status = Enums['report_status']
type Reason = Enums['follow_up_reason']
export type Part = Enums['report_section'] | Enums['document_kind']

export interface BulkPartner {
  id: string
  name: string
  country: string
  email: string
  contact: string
  reports: BulkReport[]
}

export interface BulkReport {
  title: string
  period: string
  missing: Part[] // what an unsent report still lacks
  events: { from: Status | null; to: Status; at: number; by: 'partner' | 'staff'; comment?: string; reasons?: Reason[] }[]
}

const DAY = 86_400_000

// Regions, then first and last names for the contact person.
const COUNTRIES: Record<string, [places: string, first: string, last: string]> = {
  Nepal: ['Dolpa, Mustang, Humla, Jumla, Bajura, Achham, Dang, Palpa, Gulmi, Myagdi, Lamjung, Gorkha, Dhading, Ramechhap, Dolakha, Khotang, Bhojpur, Taplejung, Ilam',
    'Anita, Prakash, Sarita, Ramesh, Laxmi', 'Shrestha, Tamang, Rai, Thapa'],
  India: ['Bundelkhand, Konkan, Malwa, Vidarbha, Marathwada, Saurashtra, Kutch, Mewar, Shekhawati, Chambal, Mithila, Chhota Nagpur, Bastar, Koraput, Kalahandi, Rayalaseema, Telangana Plains, Malnad, Kodagu, Wayanad, Garo Hills, Spiti',
    'Asha, Rohan, Meera, Vikram, Lakshmi', 'Patil, Nair, Das, Sharma'],
  Bangladesh: ['Haor Basin, Barind, Bhola, Kurigram, Netrokona, Patuakhali, Satkhira, Rangpur, Sylhet Hills', 'Farida, Imran, Shirin, Tanvir', 'Hossain, Akter, Rahman'],
  Cambodia: ['Ratanakiri, Mondulkiri, Stung Treng, Kratie, Pursat, Takeo, Prey Veng, Kampot', 'Sreymom, Vuthy, Bopha, Rithy', 'Chea, Sok, Keo'],
  Guatemala: ['Ixil, Petén, Alta Verapaz, Huehuetenango, Sololá, Zacapa, Chiquimula, Quiché', 'Marta, Julio, Ana, Rigoberto', 'Tzoc, Morales, Caal'],
  Tanzania: ['Usambara, Kigoma, Singida, Mtwara, Iringa, Shinyanga, Manyara, Pemba', 'Asha, Juma, Rehema, Baraka', 'Mushi, Komba, Massawe'],
  Kenya: ['Turkana, Samburu, Kitui, Kwale, Marsabit, Baringo, Siaya, Laikipia', 'Wanjiru, Otieno, Achieng, Kiprono', 'Mwangi, Odhiambo, Chebet'],
  Peru: ['Apurímac, Huancavelica, Loreto, Cajamarca, Madre de Dios, Puno', 'Rosa, Edwin, Yeni', 'Huamán, Condori, Flores'],
  Mexico: ['Mixteca, Huasteca, Tarahumara, Costa Chica, Los Altos, Totonacapan', 'Guadalupe, Jorge, Elena', 'Hernández, López, Cruz'],
  Ethiopia: ['Gondar Highlands, Bale, Wollo, Sidama, Gambela, Afar', 'Tigist, Dawit, Hana', 'Bekele, Tesfaye, Alemu'],
  Uganda: ['Karamoja, Rwenzori, Busoga, Acholi, Ankole, West Nile', 'Grace, Moses, Aisha', 'Okello, Namukasa, Mugisha'],
  Zambia: ['Barotse, Luapula, Muchinga, Kafue', 'Chanda, Bwalya, Mercy', 'Phiri, Mwale, Tembo'],
  Malawi: ['Nsanje, Mulanje, Karonga, Mchinji, Likoma', 'Thoko, Chikondi, Limbani', 'Chirwa, Kachale, Nyirenda'],
  Indonesia: ['Flores, Sumba, Toraja, Maluku, Lombok', 'Dewi, Agus, Maria', 'Lestari, Wibowo, Nahak'],
  Honduras: ['Lempira, La Mosquitia, Olancho, Intibucá', 'Karla, Óscar, Suyapa', 'Mejía, Pineda, Reyes'],
  Bolivia: ['Potosí, Chiquitanía, Los Yungas', 'Wara, Iván, Lidia', 'Mamani, Choque, Rojas'],
  Paraguay: ['Chaco, Itapúa, Caaguazú', 'Liz, Derlis, Mirta', 'Benítez, Giménez, Ayala'],
  Vietnam: ['Hà Giang, Kon Tum, Cà Mau', 'Linh, Minh, Hoa', 'Nguyễn, Trần, Phạm'],
  Ghana: ['Volta Lake, Savannah', 'Abena, Kofi', 'Mensah, Owusu'],
  Fiji: ['Vanua Levu', 'Mere, Josefa', 'Tikoduadua, Naivalu'],
}

const KINDS = ['Sight Initiative', 'Eye Care Network', 'Vision Project', 'Community Eye Program', 'Sight Partners', 'Eye Outreach', 'Vision Collective', 'Rural Eye Clinics', 'Eye Health Mission']

const TITLES = [
  'Cataract Surgery Camps', 'School Vision Screening', 'Diabetic Eye Screening', 'Spectacles for Seniors', 'Mobile Eye Clinics',
  'Community Eye Health Workers', 'Glaucoma Case Finding', 'Vision Centre Network', 'Ophthalmic Nurse Training', 'Pediatric Eye Care',
  'Optical Workshop', 'Women’s Access to Eye Care', 'Surgical Equipment Upgrade', 'Remote Village Outreach', 'Eye Care Referral System', 'Teacher Training in Eye Health',
]

const PERIODS = [
  { period: '2026 Q4', startedDaysAgo: [10, 42], chance: 1 },
  { period: '2026 Q3', startedDaysAgo: [80, 125], chance: 0.95 },
  { period: '2026 Q2', startedDaysAgo: [170, 215], chance: 0.85 },
  { period: '2026 Q1', startedDaysAgo: [260, 305], chance: 0.6 },
] as const

/** Out of 136. With the 8 hand-written ones, about a third of all partners. */
const NOT_SUBMITTED = 43

/** How often an unsent report lacks each part: the Excel file is the barrier. */
const MISSING: Record<Part, number> = { financial: 0.87, narrative: 0.42, next_steps: 0.3, results: 0.2, summary: 0.1 }

const FOLLOW_UP = 0.38
/** How often each reason comes up in a follow-up. The narrative is also the fallback, so it leads by more than this. */
const REASONS: Record<Reason, { chance: number; comment: string }> = {
  narrative_detail: { chance: 0.5, comment: 'Please add more detail to the narrative: where the work happened, who it reached and what changed.' },
  financial_totals: { chance: 0.33, comment: 'The totals in the spreadsheet don’t match the budget lines. Please check them.' },
  results_numbers: { chance: 0.22, comment: 'Please add the number of people screened and treated to the results.' },
  wrong_period: { chance: 0.13, comment: 'One of the files covers an earlier period. Please attach the right one.' },
  next_steps_unclear: { chance: 0.09, comment: 'Please say what you plan to do next period, and by when.' },
}

/** Seeded random numbers in [0, 1) (mulberry32). */
function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const keys = <K extends string>(o: Record<K, unknown>) => Object.keys(o) as K[]

export function bulkPartners(now = Date.now()): BulkPartner[] {
  const rand = random(2026)
  const chance = (p: number) => rand() < p
  const between = (min: number, max: number) => min + rand() * (max - min)
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rand() * xs.length)]!
  /** Days, mostly near the median with a long tail, as waiting times are. */
  const days = (median: number, spread: number) =>
    median * Math.exp(spread * Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand()))

  function followUp() {
    const reasons = keys(REASONS).filter((r) => chance(REASONS[r].chance))
    if (reasons.length === 0) reasons.push('narrative_detail')
    return { reasons, comment: reasons.map((r) => REASONS[r].comment).join(' ') }
  }

  function history(started: number, draft: boolean): BulkReport['events'] {
    const events: BulkReport['events'] = [{ from: null, to: 'submitting', at: started, by: 'partner' }]
    if (draft) return events
    let at = started
    /** Adds the step if it has happened by now. */
    const step = (after: number, to: Status, by: 'partner' | 'staff', extra = {}) => {
      at += after * DAY
      if (at >= now) return false
      events.push({ from: events.at(-1)!.to, to, at, by, ...extra })
      return true
    }
    if (!step(between(2, 10), 'submitted', 'partner') || !step(days(3.4, 0.7), 'under_review', 'staff')) return events
    const reviewed = days(4.8, 0.65)
    if (!chance(FOLLOW_UP)) {
      const rejected = chance(0.05)
      step(reviewed, rejected ? 'rejected' : 'approved', 'staff', rejected ? { comment: 'This report is for a different grant. Please start a new one.' } : {})
      return events
    }
    // Most partners fix the report and send it again; some haven't yet.
    if (!step(reviewed, 'changes_requested', 'staff', followUp()) || chance(0.12)) return events
    if (!step(days(5, 0.6), 'submitting', 'partner') || !step(between(1, 5), 'submitted', 'partner')) return events
    if (step(days(2, 0.6), 'under_review', 'staff')) step(days(2, 0.6), 'approved', 'staff')
    return events
  }

  const places = Object.entries(COUNTRIES).flatMap(([country, [regions]]) => regions.split(', ').map((place) => ({ country, place })))
  // Which partners are late: shuffled, so they spread across countries.
  const late = new Set(places.map((_, i) => ({ i, order: rand() })).sort((a, b) => a.order - b.order).slice(0, NOT_SUBMITTED).map(({ i }) => i))

  return places.map(({ country, place }, i) => {
    const number = i + 15 // 1 to 14 are in seed-demo.ts
    const [, first, last] = COUNTRIES[country]!
    const titles = [...TITLES].sort(() => rand() - 0.5)
    const reports = PERIODS.flatMap(({ period, startedDaysAgo: [min, max], chance: p }, quarter) => {
      if (!chance(p)) return []
      const draft = quarter === 0 && late.has(i)
      return [{
        title: titles[quarter]!,
        period,
        missing: draft ? keys(MISSING).filter((part) => chance(MISSING[part])) : [],
        events: history(now - between(min, max) * DAY, draft),
      }]
    })
    const slug = place.normalize('NFD').replace(/[^a-zA-Z]/g, '').toLowerCase()
    return {
      id: `0b5a6d1e-0000-4c2a-9a01-${String(number).padStart(12, '0')}`,
      name: `${place} ${KINDS[i % KINDS.length]}`,
      country,
      email: `partner.${slug}@jeva.demo`,
      contact: `${pick(first.split(', '))} ${pick(last.split(', '))}`,
      reports,
    }
  })
}
