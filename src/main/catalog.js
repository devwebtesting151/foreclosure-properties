export const CATALOG = {
  countries: [
    {
      code: 'US',
      name: 'United States',
      status: 'available',
      description: 'HUD-owned homes, sheriff sales and county foreclosure auctions'
    },
    { code: 'CA', name: 'Canada', status: 'soon', description: 'Power-of-sale listings' },
    { code: 'GB', name: 'United Kingdom', status: 'soon', description: 'Auction & repossession data' },
    { code: 'AU', name: 'Australia', status: 'soon', description: 'Mortgagee-in-possession sales' },
    { code: 'MX', name: 'Mexico', status: 'soon', description: 'Bank-owned property listings' },
    { code: 'IN', name: 'India', status: 'soon', description: 'SARFAESI bank auctions' }
  ],

  sources: [
    {
      id: 'hud',
      country: 'US',
      name: 'HUD HomeStore',
      kind: 'query',
      tagline: 'Federally owned (FHA) foreclosed homes',
      description:
        'Search any city, county, state, ZIP code, street address or HUD case number. Optionally opens every listing for full details, contacts, photos and documents.',
      tags: ['Federal', 'Nationwide', 'Full details']
    },
    {
      id: 'civilview',
      country: 'US',
      name: 'CivilView Sheriff Sales',
      kind: 'counties',
      tagline: 'Sheriff sale calendars for any CivilView county',
      description:
        'Type any county name (e.g. "Allen County, OH"), a numeric countyId, or paste a CivilView URL. Optionally opens each listing for case #, starting bid, appraised value, attorney, parcel # and status history.',
      tags: ['County', 'Multi-state', 'Auction', 'Full details']
    },
    {
      id: 'miamidade',
      country: 'US',
      name: 'RealForeclose Auctions',
      kind: 'days',
      tagline: 'Florida online foreclosure auctions (Miami-Dade by default)',
      description:
        'Enter any auction dates manually. Reads the public auction preview pages. You can change the county subdomain (e.g. broward). Page layouts vary, so extraction is best-effort.',
      tags: ['County', 'Florida', 'Auction']
    }
  ],

  civilviewCounties: [
    { id: 2, name: 'Essex' },
    { id: 1, name: 'Camden' },
    { id: 3, name: 'Burlington' },
    { id: 7, name: 'Bergen' },
    { id: 25, name: 'Atlantic' },
    { id: 6, name: 'Cumberland' }
  ],

  // Suggestions only – any RealForeclose subdomain can be typed in.
  realforecloseCounties: ['miamidade', 'broward', 'palmbeach', 'hillsborough', 'orange'],

  hudPresets: ['Atascosa County, TX', 'Miami, FL', '78065', 'Newark, NJ', 'Phoenix, AZ']
}