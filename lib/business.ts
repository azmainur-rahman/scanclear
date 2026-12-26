export const PRICE = { clinic: 1200, hospital: 40_000, packet: 1.5 };
export const COST = { clinic: 300, hospital: 10_000, packet: 0.45 };
export const INPUTS = [
  { year: 1, clinics: 50, hospitals: 1, packets: 20_000 }, { year: 2, clinics: 600, hospitals: 10, packets: 300_000 },
  { year: 3, clinics: 4_000, hospitals: 80, packets: 1_600_000 }, { year: 4, clinics: 14_000, hospitals: 360, packets: 5_600_000 },
  { year: 5, clinics: 35_000, hospitals: 1_000, packets: 12_000_000 },
];
export function projection() {
  return INPUTS.map((i) => {
    const c = i.clinics * PRICE.clinic, h = i.hospitals * PRICE.hospital, p = i.packets * PRICE.packet;
    const cost = i.clinics * COST.clinic + i.hospitals * COST.hospital + i.packets * COST.packet;
    const revenue = c + h + p;
    return { ...i, clinicRevenue: c, hospitalRevenue: h, packetRevenue: p, revenue, cost, margin: (revenue - cost) / revenue };
  });
}
export const VALUE = { minutesSaved: 12, requestsPerWeek: 40, hourly: 25 };
export const hoursSaved = (VALUE.minutesSaved * VALUE.requestsPerWeek) / 60;
export const dollarsSaved = hoursSaved * VALUE.hourly;
export const money = (n: number) => `$${(n / 1e6).toFixed(2)}M`;
