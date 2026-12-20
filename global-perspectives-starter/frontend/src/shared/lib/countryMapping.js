import { COUNTRIES, parentCountry } from '@/shared/lib/countries.js';

const BROAD_REGION_COUNTRIES = {
    'EU': ['Austria', 'Belgium', 'Bulgaria', 'Croatia', 'Cyprus', 'Czech Republic', 'Denmark', 'Estonia', 'Finland', 'France', 'Germany', 'Greece', 'Hungary', 'Ireland', 'Italy', 'Latvia', 'Lithuania', 'Luxembourg', 'Malta', 'Netherlands', 'Poland', 'Portugal', 'Romania', 'Slovakia', 'Slovenia', 'Spain', 'Sweden'],
    'European Union': ['Austria', 'Belgium', 'Bulgaria', 'Croatia', 'Cyprus', 'Czech Republic', 'Denmark', 'Estonia', 'Finland', 'France', 'Germany', 'Greece', 'Hungary', 'Ireland', 'Italy', 'Latvia', 'Lithuania', 'Luxembourg', 'Malta', 'Netherlands', 'Poland', 'Portugal', 'Romania', 'Slovakia', 'Slovenia', 'Spain', 'Sweden'],
    'Europe': ['United Kingdom', 'France', 'Germany', 'Italy', 'Spain', 'Netherlands', 'Belgium', 'Switzerland', 'Austria', 'Sweden', 'Norway', 'Denmark', 'Finland', 'Poland', 'Czech Republic', 'Greece', 'Portugal', 'Ireland', 'Romania', 'Hungary', 'Ukraine', 'Serbia', 'Croatia', 'Bulgaria', 'Slovakia', 'Slovenia', 'Lithuania', 'Latvia', 'Estonia'],
    'Middle East': ['Israel', 'Palestine', 'Iran', 'Iraq', 'Saudi Arabia', 'UAE', 'Turkey', 'Syria', 'Lebanon', 'Jordan', 'Yemen', 'Oman', 'Qatar', 'Kuwait', 'Bahrain'],
    'Southeast Asia': ['Thailand', 'Vietnam', 'Philippines', 'Indonesia', 'Malaysia', 'Singapore', 'Myanmar', 'Cambodia', 'Laos', 'Brunei', 'East Timor'],
    'East Asia': ['China', 'Japan', 'South Korea', 'North Korea', 'Taiwan', 'Mongolia'],
    'South Asia': ['India', 'Pakistan', 'Bangladesh', 'Sri Lanka', 'Nepal', 'Afghanistan'],
    'Central Asia': ['Kazakhstan', 'Uzbekistan', 'Turkmenistan', 'Kyrgyzstan', 'Tajikistan'],
    'Africa': ['Nigeria', 'South Africa', 'Kenya', 'Egypt', 'Ethiopia', 'Ghana', 'Tanzania', 'Democratic Republic of the Congo', 'Sudan', 'Somalia', 'Libya', 'Tunisia', 'Morocco', 'Algeria', 'Uganda', 'Mozambique', 'Angola', 'Cameroon', 'Mali', 'Niger', 'Chad', 'Senegal', 'Rwanda', 'Zimbabwe'],
    'North Africa': ['Egypt', 'Libya', 'Tunisia', 'Morocco', 'Algeria'],
    'West Africa': ['Nigeria', 'Ghana', 'Senegal', 'Mali', 'Niger', 'Burkina Faso', 'Sierra Leone', 'Liberia'],
    'Latin America': ['Brazil', 'Mexico', 'Argentina', 'Colombia', 'Chile', 'Peru', 'Venezuela', 'Ecuador', 'Bolivia', 'Paraguay', 'Uruguay'],
    'Central America': ['Guatemala', 'Honduras', 'El Salvador', 'Nicaragua', 'Costa Rica', 'Panama', 'Belize'],
    'Caribbean': ['Cuba', 'Haiti', 'Dominican Republic', 'Jamaica', 'Trinidad and Tobago', 'Bahamas'],
    'Pacific': ['Australia', 'New Zealand', 'Fiji', 'Papua New Guinea'],
    'NATO': ['United States', 'United Kingdom', 'France', 'Germany', 'Italy', 'Canada', 'Turkey', 'Spain', 'Poland', 'Netherlands', 'Belgium', 'Norway', 'Denmark', 'Greece', 'Portugal', 'Czech Republic', 'Hungary', 'Romania', 'Bulgaria', 'Croatia', 'Slovakia', 'Slovenia', 'Lithuania', 'Latvia', 'Estonia', 'Finland', 'Sweden'],
    'BRICS': ['Brazil', 'Russia', 'India', 'China', 'South Africa', 'Egypt', 'Ethiopia', 'Iran', 'Saudi Arabia', 'UAE'],
    'G7': ['United States', 'United Kingdom', 'France', 'Germany', 'Italy', 'Canada', 'Japan'],
};

const canon = (name) => parentCountry(name)?.name || name;
const _COUNTRY_TO_BROAD_REGIONS = {};
for (const [region, countries] of Object.entries(BROAD_REGION_COUNTRIES)) {
    for (const country of countries) {
        (_COUNTRY_TO_BROAD_REGIONS[canon(country)] ||= []).push(region);
    }
}

export function getBroadRegionsForCountry(countryName) {
    return _COUNTRY_TO_BROAD_REGIONS[canon(countryName)] || [];
}

const ISO_CODE_TO_REGION = {
    'AF': 'Asia',
    'AM': 'Asia',
    'AZ': 'Asia',
    'BD': 'Asia',
    'BN': 'Asia',
    'BT': 'Asia',
    'CN': 'Asia',
    'GE': 'Asia',
    'ID': 'Asia',
    'IN': 'Asia',
    'JP': 'Asia',
    'KG': 'Asia',
    'KH': 'Asia',
    'KP': 'Asia',
    'KR': 'Asia',
    'KZ': 'Asia',
    'LA': 'Asia',
    'LK': 'Asia',
    'MM': 'Asia',
    'MN': 'Asia',
    'MV': 'Asia',
    'MY': 'Asia',
    'NP': 'Asia',
    'PH': 'Asia',
    'PK': 'Asia',
    'SG': 'Asia',
    'TH': 'Asia',
    'TJ': 'Asia',
    'TL': 'Asia',
    'TM': 'Asia',
    'TW': 'Asia',
    'UZ': 'Asia',
    'VN': 'Asia',

    'AL': 'Europe',
    'AD': 'Europe',
    'AT': 'Europe',
    'BA': 'Europe',
    'BE': 'Europe',
    'BG': 'Europe',
    'BY': 'Europe',
    'CH': 'Europe',
    'CY': 'Europe',
    'CZ': 'Europe',
    'DE': 'Europe',
    'DK': 'Europe',
    'EE': 'Europe',
    'ES': 'Europe',
    'FI': 'Europe',
    'FR': 'Europe',
    'GB': 'Europe',
    'GR': 'Europe',
    'HR': 'Europe',
    'HU': 'Europe',
    'IE': 'Europe',
    'IS': 'Europe',
    'IT': 'Europe',
    'LI': 'Europe',
    'LT': 'Europe',
    'LU': 'Europe',
    'LV': 'Europe',
    'MC': 'Europe',
    'MD': 'Europe',
    'ME': 'Europe',
    'MK': 'Europe',
    'MT': 'Europe',
    'NL': 'Europe',
    'NO': 'Europe',
    'PL': 'Europe',
    'PT': 'Europe',
    'RO': 'Europe',
    'RS': 'Europe',
    'RU': 'Europe',
    'SE': 'Europe',
    'SI': 'Europe',
    'SK': 'Europe',
    'SM': 'Europe',
    'UA': 'Europe',
    'VA': 'Europe',
    'XK': 'Europe',

    'AE': 'Middle East',
    'BH': 'Middle East',
    'IL': 'Middle East',
    'IQ': 'Middle East',
    'IR': 'Middle East',
    'JO': 'Middle East',
    'KW': 'Middle East',
    'LB': 'Middle East',
    'OM': 'Middle East',
    'PS': 'Middle East',
    'QA': 'Middle East',
    'SA': 'Middle East',
    'SY': 'Middle East',
    'TR': 'Middle East',
    'YE': 'Middle East',

    'AO': 'Africa',
    'BF': 'Africa',
    'BI': 'Africa',
    'BJ': 'Africa',
    'BW': 'Africa',
    'CD': 'Africa',
    'CF': 'Africa',
    'CG': 'Africa',
    'CI': 'Africa',
    'CM': 'Africa',
    'CV': 'Africa',
    'DJ': 'Africa',
    'DZ': 'Africa',
    'EG': 'Africa',
    'ER': 'Africa',
    'ET': 'Africa',
    'GA': 'Africa',
    'GH': 'Africa',
    'GM': 'Africa',
    'GN': 'Africa',
    'GQ': 'Africa',
    'GW': 'Africa',
    'KE': 'Africa',
    'KM': 'Africa',
    'LR': 'Africa',
    'LS': 'Africa',
    'LY': 'Africa',
    'MA': 'Africa',
    'MG': 'Africa',
    'ML': 'Africa',
    'MR': 'Africa',
    'MU': 'Africa',
    'MW': 'Africa',
    'MZ': 'Africa',
    'NA': 'Africa',
    'NE': 'Africa',
    'NG': 'Africa',
    'RW': 'Africa',
    'SC': 'Africa',
    'SD': 'Africa',
    'SL': 'Africa',
    'SN': 'Africa',
    'SO': 'Africa',
    'SS': 'Africa',
    'ST': 'Africa',
    'SZ': 'Africa',
    'TD': 'Africa',
    'TG': 'Africa',
    'TN': 'Africa',
    'TZ': 'Africa',
    'UG': 'Africa',
    'ZA': 'Africa',
    'ZM': 'Africa',
    'ZW': 'Africa',

    'AG': 'North America',
    'BB': 'North America',
    'BS': 'North America',
    'BZ': 'North America',
    'CA': 'North America',
    'CR': 'North America',
    'CU': 'North America',
    'DM': 'North America',
    'DO': 'North America',
    'GD': 'North America',
    'GT': 'North America',
    'HN': 'North America',
    'HT': 'North America',
    'JM': 'North America',
    'KN': 'North America',
    'LC': 'North America',
    'MX': 'North America',
    'NI': 'North America',
    'PA': 'North America',
    'SV': 'North America',
    'TT': 'North America',
    'US': 'North America',
    'VC': 'North America',

    'AR': 'South America',
    'BO': 'South America',
    'BR': 'South America',
    'CL': 'South America',
    'CO': 'South America',
    'EC': 'South America',
    'GY': 'South America',
    'PE': 'South America',
    'PY': 'South America',
    'SR': 'South America',
    'UY': 'South America',
    'VE': 'South America',

    'AU': 'Oceania',
    'FJ': 'Oceania',
    'FM': 'Oceania',
    'KI': 'Oceania',
    'MH': 'Oceania',
    'NR': 'Oceania',
    'NZ': 'Oceania',
    'PG': 'Oceania',
    'PW': 'Oceania',
    'SB': 'Oceania',
    'TO': 'Oceania',
    'TV': 'Oceania',
    'VU': 'Oceania',
    'WS': 'Oceania',

    'EU': 'Europe',
};

const BLOC_CODES = { eu: 'EU', 'european union': 'EU' };

export function regionToCountryCode(regionName) {
    if (!regionName || typeof regionName !== 'string') return null;
    const name = regionName.trim().replace(/['\u2019]s$/, '');
    const country = parentCountry(name);
    if (country) return COUNTRIES[country.iso3].iso2;
    return BLOC_CODES[name.toLowerCase()] || null;
}

export function getTopicCountryCodes(topic) {
    const codes = new Set();

    if (Array.isArray(topic.regions)) {
        topic.regions.forEach(region => {
            const code = regionToCountryCode(region);
            if (code) codes.add(code);
        });
    }

    return Array.from(codes);
}

export function getRegionFromCountryCode(code) {
    if (!code || typeof code !== 'string') return null;
    const upperCode = code.toUpperCase();
    return ISO_CODE_TO_REGION[upperCode] || null;
}

export function getTopicRegion(topic) {
    if (!topic) return 'World';

    const countryCodes = getTopicCountryCodes(topic);

    if (countryCodes.length === 0) return 'World';

    const regions = countryCodes
        .map(code => getRegionFromCountryCode(code))
        .filter(region => region && region !== 'World');

    if (regions.length === 0) return 'World';

    const uniqueRegions = [...new Set(regions)];

    if (uniqueRegions.length === 1) {
        return uniqueRegions[0];
    }

    return 'World';
}

export function categorizeTopicsByRegion(topics) {
    const regions = {
        'Asia': [],
        'Africa': [],
        'North America': [],
        'Europe': [],
        'Middle East': [],
        'South America': [],
        'Oceania': [],
        'World': []
    };

    if (!Array.isArray(topics)) return regions;

    topics.forEach(topic => {
        const region = getTopicRegion(topic);
        if (regions[region]) {
            regions[region].push(topic);
        } else {
            regions['World'].push(topic);
        }
    });

    return regions;
}
