import type { DataRow } from './types.ts';

export interface SampleDatasetDefinition {
  id: string;
  name: string;
  shortName: string;
  category: string;
  description: string;
  headers: string[];
  rows: DataRow[];
}

function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function normalNoise(rng: () => number, stdDev = 1): number {
  const u1 = Math.max(1e-7, rng());
  const u2 = rng();
  const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  return z * stdDev;
}

function round(v: number, d = 1): number {
  const f = 10 ** d;
  return Math.round(v * f) / f;
}

function buildAirQualityDataset(): SampleDatasetDefinition {
  const rng = createRng(202604);
  const cities = [
    { city: 'Delhi', region: 'South Asia', baseAqi: 184, baseTemp: 25.5, tempAmp: 10.5, baseHum: 56, baseWind: 8.5, seasonShift: 1 },
    { city: 'Beijing', region: 'East Asia', baseAqi: 136, baseTemp: 13.5, tempAmp: 15.0, baseHum: 52, baseWind: 11.0, seasonShift: 1 },
    { city: 'Cairo', region: 'MENA', baseAqi: 129, baseTemp: 23.0, tempAmp: 8.5, baseHum: 46, baseWind: 12.2, seasonShift: 0.6 },
    { city: 'Mexico City', region: 'Latin America', baseAqi: 104, baseTemp: 17.5, tempAmp: 4.5, baseHum: 55, baseWind: 9.8, seasonShift: 0.7 },
    { city: 'Los Angeles', region: 'North America', baseAqi: 82, baseTemp: 19.2, tempAmp: 5.8, baseHum: 62, baseWind: 11.5, seasonShift: -0.5 },
    { city: 'São Paulo', region: 'Latin America', baseAqi: 74, baseTemp: 20.5, tempAmp: 5.0, baseHum: 73, baseWind: 12.0, seasonShift: -0.3 },
    { city: 'London', region: 'Europe', baseAqi: 54, baseTemp: 11.8, tempAmp: 7.2, baseHum: 77, baseWind: 16.4, seasonShift: 0.4 },
    { city: 'Tokyo', region: 'East Asia', baseAqi: 51, baseTemp: 16.0, tempAmp: 10.2, baseHum: 68, baseWind: 15.2, seasonShift: 0.3 },
    { city: 'Sydney', region: 'Oceania', baseAqi: 34, baseTemp: 18.8, tempAmp: 6.2, baseHum: 66, baseWind: 18.0, seasonShift: -0.2 },
    { city: 'Zurich', region: 'Europe', baseAqi: 29, baseTemp: 10.2, tempAmp: 9.5, baseHum: 74, baseWind: 15.8, seasonShift: 0.2 },
  ];

  // 18 months from 2025-01 to 2026-06, 2 readings per month per city = 360 rows
  const dates: string[] = [];
  for (let m = 0; m < 18; m++) {
    const year = 2025 + Math.floor(m / 12);
    const month = (m % 12) + 1;
    const mm = String(month).padStart(2, '0');
    dates.push(`${year}-${mm}-05`);
    dates.push(`${year}-${mm}-19`);
  }

  const rows: DataRow[] = [];
  for (let dIdx = 0; dIdx < dates.length; dIdx++) {
    const dateStr = dates[dIdx];
    const monthNum = Number(dateStr.slice(5, 7));
    const seasonalWave = Math.cos(((monthNum - 1) / 12) * 2 * Math.PI); // +1 in Jan, -1 in Jul
    const secularImprovement = -0.32 * dIdx; // gradual policy improvement across 18 months

    for (const c of cities) {
      const temp = round(c.baseTemp - seasonalWave * c.tempAmp + normalNoise(rng, 2.2), 1);
      const wind = round(Math.max(2.5, c.baseWind + normalNoise(rng, 2.8) - seasonalWave * 1.4), 1);
      const humidity = round(Math.min(96, Math.max(18, c.baseHum + normalNoise(rng, 7.5))), 1);

      // AQI correlates negatively with wind speed, moderately with cooler winter inversions, plus slight secular improvement
      let aqi =
        c.baseAqi +
        seasonalWave * 24 * c.seasonShift -
        (wind - c.baseWind) * 3.8 +
        (temp - c.baseTemp) * 0.65 +
        secularImprovement +
        normalNoise(rng, 11.5);
      aqi = Math.max(12, Math.round(aqi));

      const pm25 = round(Math.max(4, aqi * 0.48 + normalNoise(rng, 4.2)), 1);
      const pm10 = round(Math.max(8, pm25 * 1.62 + normalNoise(rng, 7.5)), 1);
      const no2 = round(Math.max(5, aqi * 0.31 + normalNoise(rng, 5.1)), 1);

      rows.push({
        Date: dateStr,
        City: c.city,
        Region: c.region,
        AQI: aqi,
        PM2_5: pm25,
        PM10: pm10,
        NO2_ppb: no2,
        Temperature_C: temp,
        Humidity_Pct: humidity,
        Wind_Speed_kmh: wind,
      });
    }
  }

  // Inject 5 realistic extreme environmental anomaly events (wildfire smoke / severe winter smog / dust storm)
  const anomalyOverrides: Array<{ idx: number; aqi: number; pm25: number; pm10: number; wind: number }> = [
    { idx: 10, aqi: 468, pm25: 238.4, pm10: 382.0, wind: 2.1 }, // Delhi severe Jan smog
    { idx: 21, aqi: 392, pm25: 194.2, pm10: 334.5, wind: 3.0 }, // Beijing winter inversion
    { idx: 144, aqi: 348, pm25: 171.6, pm10: 279.0, wind: 4.2 }, // Los Angeles wildfire plume
    { idx: 240, aqi: 441, pm25: 221.0, pm10: 356.8, wind: 2.4 }, // Delhi late-autumn crop-burning smog
    { idx: 92, aqi: 358, pm25: 158.0, pm10: 365.4, wind: 26.5 }, // Cairo spring Khamsin dust storm
  ];
  for (const ov of anomalyOverrides) {
    if (rows[ov.idx]) {
      rows[ov.idx].AQI = ov.aqi;
      rows[ov.idx].PM2_5 = ov.pm25;
      rows[ov.idx].PM10 = ov.pm10;
      rows[ov.idx].Wind_Speed_kmh = ov.wind;
    }
  }

  // Inject realistic data quality gaps (missing sensor values + 2 duplicate records)
  rows[33].PM10 = null;
  rows[87].Humidity_Pct = null;
  rows[162].PM10 = null;
  rows[219].NO2_ppb = null;
  rows[284].Humidity_Pct = null;
  rows.push({ ...rows[14] });
  rows.push({ ...rows[108] });

  return {
    id: 'sample-air-quality',
    name: 'Global Air Quality & Weather (2025–2026)',
    shortName: 'Air Quality & Weather',
    category: 'Environmental Telemetry',
    description:
      '362 bi-monthly monitoring observations across 10 major cities with AQI, particulate matter (PM2.5, PM10), NO2, and meteorological factors.',
    headers: [
      'Date',
      'City',
      'Region',
      'AQI',
      'PM2_5',
      'PM10',
      'NO2_ppb',
      'Temperature_C',
      'Humidity_Pct',
      'Wind_Speed_kmh',
    ],
    rows,
  };
}

function buildSaasRevenueDataset(): SampleDatasetDefinition {
  const rng = createRng(99102);
  const segments = [
    { segment: 'Enterprise', baseMrr: 148000, growth: 0.036, churn: 1.4, cac: 6800, nps: 54 },
    { segment: 'Mid-Market', baseMrr: 96000, growth: 0.029, churn: 2.6, cac: 2900, nps: 47 },
    { segment: 'SMB', baseMrr: 54000, growth: 0.021, churn: 4.8, cac: 950, nps: 39 },
  ];
  const regions = [
    { region: 'North America', scale: 1.25 },
    { region: 'Europe', scale: 0.94 },
    { region: 'APAC', scale: 0.72 },
    { region: 'LATAM', scale: 0.45 },
  ];

  const rows: DataRow[] = [];
  for (let m = 0; m < 18; m++) {
    const year = 2025 + Math.floor(m / 12);
    const month = String((m % 12) + 1).padStart(2, '0');
    const dateStr = `${year}-${month}-01`;

    for (const reg of regions) {
      for (const seg of segments) {
        const compound = (1 + seg.growth) ** m;
        const mrr = Math.round(seg.baseMrr * reg.scale * compound * (1 + normalNoise(rng, 0.045)));
        const newCustomers = Math.max(
          2,
          Math.round((seg.segment === 'Enterprise' ? 5 : seg.segment === 'Mid-Market' ? 18 : 52) * reg.scale * (1 + m * 0.015) + normalNoise(rng, 3))
        );
        const tickets = Math.max(
          8,
          Math.round((seg.segment === 'SMB' ? 95 : seg.segment === 'Mid-Market' ? 62 : 36) * reg.scale + normalNoise(rng, 12))
        );
        const nps = round(Math.min(82, Math.max(8, seg.nps - (tickets - 55) * 0.28 + normalNoise(rng, 4.2))), 1);
        const churn = round(Math.max(0.4, seg.churn + (50 - nps) * 0.055 + normalNoise(rng, 0.45)), 2);
        const cac = Math.round(Math.max(400, seg.cac * (1 + m * 0.008) + normalNoise(rng, seg.cac * 0.08)));
        const expansion = Math.round(Math.max(0, mrr * (seg.segment === 'Enterprise' ? 0.11 : 0.06) + normalNoise(rng, 2200)));

        rows.push({
          Date: dateStr,
          Region: reg.region,
          Segment: seg.segment,
          MRR_USD: mrr,
          New_Customers: newCustomers,
          Churn_Rate_Pct: churn,
          CAC_USD: cac,
          NPS_Score: nps,
          Support_Tickets: tickets,
          Expansion_USD: expansion,
        });
      }
    }
  }

  // Inject realistic anomalies & missing fields
  rows[74].Support_Tickets = 264;
  rows[74].NPS_Score = 9.5;
  rows[74].Churn_Rate_Pct = 9.4;
  rows[168].MRR_USD = 512000;
  rows[168].Expansion_USD = 148000;
  rows[41].NPS_Score = null;
  rows[119].CAC_USD = null;
  rows.push({ ...rows[22] });

  return {
    id: 'sample-saas-revenue',
    name: 'B2B SaaS Revenue & Retention (2025–2026)',
    shortName: 'SaaS Revenue & Cohorts',
    category: 'Business Metrics',
    description:
      '217 monthly regional cohort records covering MRR, expansion revenue, churn rate, CAC, support ticket load, and NPS across three customer tiers.',
    headers: [
      'Date',
      'Region',
      'Segment',
      'MRR_USD',
      'New_Customers',
      'Churn_Rate_Pct',
      'CAC_USD',
      'NPS_Score',
      'Support_Tickets',
      'Expansion_USD',
    ],
    rows,
  };
}

function buildEcommerceDataset(): SampleDatasetDefinition {
  const rng = createRng(44081);
  const categories = [
    { name: 'Electronics', avgVal: 320, stdVal: 95, returnProb: 0.11 },
    { name: 'Home & Kitchen', avgVal: 142, stdVal: 48, returnProb: 0.08 },
    { name: 'Apparel', avgVal: 96, stdVal: 34, returnProb: 0.19 },
    { name: 'Outdoor Gear', avgVal: 215, stdVal: 72, returnProb: 0.09 },
    { name: 'Beauty', avgVal: 68, stdVal: 22, returnProb: 0.06 },
  ];
  const channels = ['Direct Web', 'Mobile App', 'Marketplace', 'Partner'];

  const rows: DataRow[] = [];
  const startTime = Date.UTC(2025, 6, 1);

  for (let i = 0; i < 280; i++) {
    const dayOffset = Math.floor((i / 280) * 300);
    const dt = new Date(startTime + dayOffset * 86400000);
    const dateStr = dt.toISOString().slice(0, 10);
    const cat = categories[Math.floor(rng() * categories.length)];
    const channel = channels[Math.floor(rng() * channels.length)];

    const discount = round(Math.max(0, Math.min(40, Math.round((rng() ** 1.6) * 35))), 0);
    const orderVal = round(Math.max(18, cat.avgVal + normalNoise(rng, cat.stdVal) - discount * 1.1), 2);
    const deliveryDays = round(Math.max(1, (channel === 'Mobile App' ? 2.8 : channel === 'Direct Web' ? 3.2 : 4.5) + normalNoise(rng, 1.35)), 1);
    const rating = round(Math.min(5, Math.max(1, 4.75 - deliveryDays * 0.24 + normalNoise(rng, 0.35))), 1);
    const returned = rng() < cat.returnProb + (deliveryDays > 6 ? 0.15 : 0) ? 'Yes' : 'No';

    rows.push({
      Order_Date: dateStr,
      Category: cat.name,
      Channel: channel,
      Order_Value_USD: orderVal,
      Discount_Pct: discount,
      Delivery_Days: deliveryDays,
      Customer_Rating: rating,
      Returned: returned,
    });
  }

  // Inject anomalies and minor gaps
  rows[52].Order_Value_USD = 1840.0;
  rows[137].Delivery_Days = 16.5;
  rows[137].Customer_Rating = 1.1;
  rows[203].Order_Value_USD = 1520.5;
  rows[88].Customer_Rating = null;
  rows[195].Discount_Pct = null;

  return {
    id: 'sample-ecommerce',
    name: 'E-Commerce Orders & Fulfillment',
    shortName: 'E-Commerce Fulfillment',
    category: 'Operations & Retail',
    description:
      '280 order-level fulfillment records across 5 product categories and 4 sales channels tracking order value, discounts, delivery time, ratings, and returns.',
    headers: [
      'Order_Date',
      'Category',
      'Channel',
      'Order_Value_USD',
      'Discount_Pct',
      'Delivery_Days',
      'Customer_Rating',
      'Returned',
    ],
    rows,
  };
}

let cachedSamples: SampleDatasetDefinition[] | null = null;

export function getSampleDatasets(): SampleDatasetDefinition[] {
  if (!cachedSamples) {
    cachedSamples = [
      buildAirQualityDataset(),
      buildSaasRevenueDataset(),
      buildEcommerceDataset(),
    ];
  }
  return cachedSamples;
}
