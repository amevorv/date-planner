"""Build src/data/ghana.json from an OpenStreetMap extract of Ghana.

Usage: python scripts/build_places.py ghana-latest.osm.pbf 2026-12-29
See README.md for where the extract comes from.
"""
import json
import math
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

import osmium

ROOT = Path(__file__).resolve().parent.parent
KEYS = ('amenity', 'leisure', 'tourism', 'shop', 'natural', 'craft', 'sport', 'historic',
        'waterway', 'place', 'boundary', 'cuisine')
SETTLEMENTS = {'city', 'town', 'suburb', 'neighbourhood', 'quarter', 'village'}
FREE, LOW, MID, HIGH = 0, 1, 2, 3

# These are never a date, whatever they are tagged as.
JUNK = re.compile(r'church|chapel|ministr(y|ies)\b|mosque|electric|\bfm\b|\btv\b|registry|junction|taxi|'
                  r'\bschool\b|hospital|clinic|christ|cold store|water closet|toilet|assembl(y|ies)|catholic|pastoral|'
                  r'i don.t know|^pie kpong$|printing press|^guest ?house$', re.I)

RESTAURANT_THEMES = re.compile(r'chinese|indian|italian|thai|japanese|sushi|korean|lebanese|turkish|mexican|'
                               r'spanish|german|french|ethiopian|caribbean|asian|brazilian|vietnamese')
FINE = re.compile(r'french|fine_dining|steak|seafood|sushi|japanese')
CHEAP = re.compile(r'burger|pizza|chicken|sandwich|kebab|waakye|kenkey|local|regional|ghanaian|african')


def classify(t):
    """Return ({idea: price}, {idea: price}) for exact and similar matches."""
    exact, similar = {}, {}
    name = t.get('name', '')
    amenity, leisure, tourism, shop = (t.get(k, '') for k in ('amenity', 'leisure', 'tourism', 'shop'))
    natural, craft, sport, historic = (t.get(k, '') for k in ('natural', 'craft', 'sport', 'historic'))
    cuisine = t.get('cuisine', '').lower()
    has = lambda pattern: re.search(pattern, name, re.I)

    def yes(price, *ideas):
        for idea in ideas:
            exact.setdefault(idea, price)

    def near(price, *ideas):
        for idea in ideas:
            similar.setdefault(idea, price)

    # Food and drink
    if amenity == 'restaurant':
        price = HIGH if FINE.search(cuisine) else LOW if CHEAP.search(cuisine) else MID
        yes(price, 'dinner')
        if FINE.search(cuisine):
            yes(HIGH, 'fancy-restaurant')
        elif RESTAURANT_THEMES.search(cuisine):
            near(MID, 'fancy-restaurant')
        if RESTAURANT_THEMES.search(cuisine):
            yes(price, 'themed-dinner')
    if amenity in ('fast_food', 'food_court'):
        near(LOW, 'dinner', 'car-date')
    if t.get('drive_through') == 'yes' and amenity == 'fast_food':
        yes(LOW, 'car-date')
    if tourism == 'hotel' and t.get('stars', '')[:1] in ('4', '5'):
        near(HIGH, 'fancy-restaurant', 'spa')
    if amenity == 'ice_cream' or shop == 'ice_cream' or re.search('ice_cream|frozen_yogurt|gelato', cuisine) \
            or (amenity and has(r'ice ?cream|gelato|yogh?urt')):
        yes(LOW, 'ice-cream')
        near(LOW, 'night-drive')
    if amenity in ('pub', 'bar'):
        near(LOW, 'quiz', 'karaoke')
    if amenity == 'bar' and has(r'wine'):
        near(MID, 'wine-and-paint')
    if amenity in ('bar', 'pub', 'nightclub', 'restaurant', 'cafe'):
        if has(r'jazz'):
            yes(MID, 'jazz')
        elif t.get('live_music') == 'yes' or amenity == 'nightclub':
            near(MID, 'jazz')
        if has(r'karaoke') or t.get('karaoke') == 'yes':
            yes(MID, 'karaoke')
    if amenity == 'nightclub':
        near(MID, 'karaoke')
    if amenity == 'cafe':
        near(LOW, 'game-night', 'library')

    # Games and screens
    if leisure == 'amusement_arcade' or has(r'\barcade\b'):
        yes(LOW, 'arcade', 'game-night')
        near(LOW, 'escape-room')
    if has(r'\bgam(es?|ing)\b.*(cent(er|re)|lounge|zone|house|arena)') and not shop:
        near(LOW, 'arcade', 'game-night', 'escape-room')
    if tourism == 'theme_park' or leisure in ('miniature_golf', 'water_park'):
        near(MID, 'arcade', 'xtreme', 'bowling', 'escape-room')
    if leisure == 'bowling_alley' or '10pin' in sport:
        yes(MID, 'bowling')
    if leisure == 'escape_game' or has(r'escape room'):
        yes(MID, 'escape-room')
    if amenity == 'cinema':
        yes(MID, 'cinema', 'movie-night')
    if amenity == 'theatre':
        near(MID, 'cinema', 'movie-night', 'jazz')

    # Art and making things
    art = tourism == 'gallery' or amenity == 'arts_centre'
    if art or shop == 'art' or craft == 'art':
        yes(FREE if tourism == 'gallery' else LOW, 'art-gallery')
        near(MID, 'sip-and-paint', 'wine-and-paint')
    if craft == 'pottery' or shop == 'pottery' or (has(r'potter(y|ies)\b') and not shop):
        yes(MID, 'pottery')
    if amenity == 'arts_centre' or craft == 'handicraft' or shop == 'craft' or has(r'(craft|arts?) (village|cent(er|re)|market)'):
        near(LOW, 'pottery', 'art-gallery')
    if amenity == 'cooking_school' or has(r'culinary|cooking (class|school)'):
        yes(MID, 'cooking')
    if amenity == 'marketplace' or shop == 'supermarket':
        near(LOW, 'cooking')
    if amenity == 'marketplace':
        near(LOW, 'thrift', 'photography')
    if shop in ('second_hand', 'charity') or has(r'\bthrift|kantamanto'):
        yes(LOW, 'thrift')
    if amenity == 'library':
        yes(FREE, 'library')
    if shop == 'books':
        yes(LOW, 'library')

    # Body
    if leisure in ('fitness_centre', 'sports_centre') or (has(r'\bgym\b') and not shop):
        yes(LOW, 'gym')
    if leisure in ('spa', 'sauna') or shop == 'massage' or has(r'\bspa\b|massage') and amenity != 'pharmacy':
        yes(HIGH, 'spa')

    # Outdoors
    park = leisure in ('park', 'garden')
    reserve = leisure == 'nature_reserve' or t.get('boundary') == 'national_park' or \
        (t.get('boundary') == 'protected_area' and has(r'park|reserve|sanctuary|forest'))
    waterfall = t.get('waterway') == 'waterfall' or natural == 'waterfall' or has(r'water ?falls?\b') and not (amenity or shop or tourism in ('hotel', 'guest_house'))
    beach = natural == 'beach' or leisure == 'beach_resort' or (tourism == 'attraction' and has(r'beach'))
    if park:
        yes(FREE, 'picnic', 'outdoor', 'night-picnic')
    if tourism == 'picnic_site':
        yes(FREE, 'picnic', 'outdoor')
    if reserve:
        yes(LOW, 'hiking', 'outdoor', 'road-trip')
    if waterfall:
        yes(LOW, 'hiking', 'outdoor', 'road-trip')
        near(LOW, 'picnic', 'xtreme')
    if natural in ('peak', 'hill'):
        yes(FREE, 'hiking')
    if beach:
        price = LOW if leisure == 'beach_resort' else FREE
        yes(price, 'beach')
        near(price, 'outdoor', 'picnic', 'night-picnic', 'car-date')
        if leisure == 'beach_resort':
            near(price, 'yacht')
    if tourism == 'viewpoint':
        yes(FREE, 'car-date', 'night-drive', 'photography')
        near(FREE, 'hiking')
    if tourism == 'zoo' or tourism == 'aquarium' or has(r'\bzoo\b') and not amenity:
        yes(LOW, 'zoo')
    if has(r'sanctuary|safari|wildlife') and (tourism or reserve) and tourism not in ('hotel', 'guest_house', 'hostel'):
        near(LOW, 'zoo')
    if re.search(r'climbing|karting|parachut|free_flying|paraglid|paintball|horse|equestrian', sport) or \
            has(r'canopy|zip ?line|go.?kart|paintball|paraglid|quad ?bik') and not shop:
        yes(HIGH, 'xtreme')
    if leisure == 'marina' or shop == 'boat_rental' or amenity == 'boat_rental' or \
            (has(r'boat (club|cruise|ride|tour)|yacht|sailing|cruise') and not shop):
        yes(HIGH, 'yacht')
    if amenity == 'ferry_terminal':
        near(LOW, 'yacht')

    # Sights
    fort = historic in ('castle', 'fort', 'fortress') or has(r'^(fort|cape coast castle|elmina castle|osu castle)\b') and (historic or tourism)
    if tourism == 'museum' or fort:
        yes(LOW, 'museum')
    if fort or tourism == 'attraction':
        yes(LOW, 'road-trip')
    if fort or tourism == 'artwork' or historic in ('monument', 'memorial', 'ruins'):
        yes(FREE, 'photography')
    if historic == 'monument':
        near(FREE, 'night-drive')

    # More days out
    lodging = tourism in ('hotel', 'guest_house', 'hostel', 'apartment', 'chalet', 'motel')
    # Chiefs' palaces are also tagged as castles, so go by the name.
    if fort and has(r'\bfort\b|castle|slave') and (historic or not lodging):
        yes(LOW, 'castles')
    elif historic in ('castle', 'fort') or has(r'\bpalace\b') and (historic or tourism == 'attraction'):
        near(LOW, 'castles')
    if waterfall:
        yes(LOW, 'waterfall')
    if tourism == 'zoo' or (has(r'sanctuary|safari|wildlife|national park|resource reserve|game reserve')
                            and (tourism or reserve or natural) and not lodging):
        yes(LOW, 'wildlife')
    elif reserve:
        near(LOW, 'wildlife')
    if craft == 'handicraft' or has(r'\bbeads?\b|\bkente\b|adinkra print|batik|craft (village|cent(er|re)|market)') \
            and shop not in ('kiosk', 'shoes', 'hairdresser', 'beauty') and not lodging:
        yes(LOW, 'beads-kente')
    elif art or shop in ('art', 'fabric', 'gift'):
        near(LOW, 'beads-kente')
    # Korle Lagoon is heavily polluted.
    if has(r'\blake\b|lagoon') and not has('korle') and (natural in ('water', 'wetland') or tourism == 'attraction' or reserve):
        yes(FREE, 'lakeside')
    elif has(r'\blake(side|view)?\b|lagoon|volta|river') and (leisure in ('park', 'garden', 'beach_resort') or lodging and has('resort')):
        near(LOW, 'lakeside')
    if (leisure == 'swimming_pool' and not has('estate')) or leisure == 'water_park':
        yes(LOW, 'swimming')
    if leisure == 'beach_resort' or lodging and t.get('swimming_pool') == 'yes':
        near(LOW, 'swimming')
    if leisure in ('golf_course', 'miniature_golf') and not has(r'\bno\.? ?\d+$'):
        yes(LOW if leisure == 'miniature_golf' else HIGH, 'golf')
    if lodging and has(r'\bresort\b|eco.?lodge|beach hotel') or leisure == 'resort':
        yes(HIGH, 'staycation')
    elif lodging and (t.get('stars', '')[:1] in ('4', '5') or has(r'\blodge\b')):
        near(HIGH, 'staycation')
    if amenity == 'marketplace':
        yes(LOW, 'market-day')
        near(LOW, 'street-food')
    if shop == 'mall':
        yes(LOW, 'mall')
    if amenity in ('fast_food', 'food_court') or (amenity and has(r'waakye|kelewele|kebab|kenkey|chop ?bar|khebab')):
        yes(LOW, 'street-food')
    if amenity == 'nightclub':
        yes(MID, 'clubbing')
        near(MID, 'dance-class')
    if amenity == 'bar' and has(r'lounge|club'):
        near(MID, 'clubbing', 'rooftop')
    if has(r'roof ?top|\broof top\b|sky ?bar') and amenity:
        yes(MID, 'rooftop')
    if leisure == 'stadium' and 'equestrian' not in sport and not has('hockey|boxing'):
        yes(LOW, 'football')
    elif leisure in ('pitch', 'sports_centre') and 'soccer' in sport:
        near(FREE, 'football')
    if re.search('tennis|basketball|badminton|padel', sport) or has(r'(tennis|basketball|badminton|padel) (court|club)'):
        yes(LOW, 'tennis-basketball')
    if amenity == 'theatre' and not has('surgical|college'):
        yes(MID, 'theatre')
    elif amenity in ('arts_centre', 'events_venue'):
        near(MID, 'theatre')
    if re.search('horse|equestrian', sport):
        yes(HIGH, 'horse-riding')
    if tourism in ('camp_site', 'caravan_site') and not has('orphan|mine camp|of god'):
        yes(LOW, 'camping')
    elif tourism == 'viewpoint' or (reserve and has('park|resource reserve')):
        near(LOW, 'camping')
    if leisure == 'dance' or amenity == 'dancing_school' or has(r'salsa|dance (school|studio|class|academy)'):
        yes(LOW, 'dance-class')
    if has(r'\byoga\b|pilates') or 'yoga' in sport:
        yes(LOW, 'yoga')
    elif leisure == 'fitness_centre':
        near(LOW, 'yoga')
    if amenity == 'bicycle_rental' or has(r'\bbike.*(tour|rental)'):
        yes(LOW, 'bike-ride')

    if t.get('fee') == 'no':
        exact = dict.fromkeys(exact, FREE)
    return exact, {k: v for k, v in similar.items() if k not in exact}


def km(a, b):
    return math.hypot((a[0] - b[0]) * 111.2, (a[1] - b[1]) * 111.2 * math.cos(math.radians(a[0])))


def inside(lat, lon, ring):
    hit = False
    for (y1, x1), (y2, x2) in zip(ring, ring[1:]):
        if (y1 > lat) != (y2 > lat) and lon < (x2 - x1) * (lat - y1) / (y2 - y1) + x1:
            hit = not hit
    return hit


def web(value):
    value = (value or '').split(';')[0].strip()
    if not value:
        return ''
    if not re.match(r'https?://', value, re.I):
        value = 'https://' + value
    return value if re.match(r'https?://[\w.-]+\.\w+', value) else ''


def main(source, data_date):
    ideas = re.findall(r"\{ id: '([^']+)'", (ROOT / 'src/ideas.ts').read_text())
    raw, settlements, regions = [], [], []
    for o in osmium.FileProcessor(source).with_areas().with_filter(osmium.filter.KeyFilter(*KEYS)):
        if o.is_node():
            lat, lon = o.location.lat, o.location.lon
        elif o.is_area():
            rings = [[(n.lat, n.lon) for n in ring] for ring in o.outer_rings()]
            points = [p for ring in rings for p in ring]
            if not points:
                continue
            lat = (min(p[0] for p in points) + max(p[0] for p in points)) / 2
            lon = (min(p[1] for p in points) + max(p[1] for p in points)) / 2
            if o.tags.get('boundary') == 'administrative' and o.tags.get('admin_level') == '4':
                boxes = [(min(p[0] for p in r), max(p[0] for p in r), min(p[1] for p in r), max(p[1] for p in r), r)
                         for r in rings]
                regions.append((o.tags.get('name:en') or o.tags.get('name', ''), boxes))
                continue
        else:
            continue
        tags = dict(o.tags)
        name = (tags.get('name:en') or tags.get('name') or '').strip()
        if tags.get('place') in SETTLEMENTS and name:
            settlements.append((name, tags['place'], lat, lon))
        if name and tags.get('access') not in ('private', 'no'):
            tags['name'] = name
            raw.append((lat, lon, tags))

    def region_of(lat, lon):
        for name, rings in regions:
            if any(s <= lat <= n and w <= lon <= e and inside(lat, lon, ring) for s, n, w, e, ring in rings):
                return re.sub(r'\s+Region$', '', name)
        return ''

    # The extract runs slightly over the border, so keep only what sits in a Ghanaian region.
    towns, seen = [], defaultdict(list)
    rank = {'city': 0, 'town': 1, 'suburb': 2, 'quarter': 3, 'neighbourhood': 3, 'village': 4}
    for name, kind, lat, lon in sorted(settlements, key=lambda s: (rank[s[1]], s[0])):
        region = region_of(lat, lon)
        if not region or any(km((lat, lon), p) < 3 for p in seen[name]):
            continue
        seen[name].append((lat, lon))
        towns.append((name, region, round(lat, 4), round(lon, 4), rank[kind]))
    grid = defaultdict(list)
    for town in towns:
        grid[(int(town[2] * 10), int(town[3] * 10))].append(town)

    def nearest(lat, lon):
        y, x = int(lat * 10), int(lon * 10)
        options = [t for dy in (-1, 0, 1) for dx in (-1, 0, 1) for t in grid[(y + dy, x + dx)]]
        return min(options, key=lambda t: km((lat, lon), (t[2], t[3])), default=None)

    places, by_name = [], defaultdict(list)
    for lat, lon, tags in raw:
        if JUNK.search(tags['name']):
            continue
        exact, similar = classify(tags)
        if not exact and not similar:
            continue
        twin = next((p for p in by_name[tags['name'].lower()] if km((lat, lon), (p['lat'], p['lon'])) < 0.3), None)
        if twin:
            # The same venue is often mapped as both a point and a building.
            twin['similar'].update({k: v for k, v in similar.items() if k not in twin['exact']})
            for idea, price in exact.items():
                twin['exact'].setdefault(idea, price)
                twin['similar'].pop(idea, None)
            continue
        town = nearest(lat, lon)
        region = region_of(lat, lon)
        if not region:
            continue
        street = ' '.join(filter(None, (tags.get('addr:housenumber'), tags.get('addr:street'))))
        place = dict(name=tags['name'], lat=round(lat, 5), lon=round(lon, 5), exact=exact, similar=similar,
                     area=', '.join(filter(None, (street, town and town[0], region))),
                     free=tags.get('fee') == 'no', note='',
                     web=web(tags.get('website') or tags.get('contact:website')),
                     phone=(tags.get('phone') or tags.get('contact:phone') or '').split(';')[0].strip())
        places.append(place)
        by_name[place['name'].lower()].append(place)

    for extra in json.loads((ROOT / 'scripts/curated.json').read_text()):
        unknown = set(extra['ideas']) - set(ideas)
        if unknown:
            sys.exit(f'curated.json has unknown ideas: {unknown}')
        if extra.get('match'):
            found = by_name[extra['name'].lower()]
            if not found:
                sys.exit(f"curated.json: {extra['name']} is no longer on the map")
            place = found[0]
        else:
            town = nearest(extra['lat'], extra['lon'])
            place = dict(name=extra['name'], lat=extra['lat'], lon=extra['lon'], exact={}, similar={},
                         area=', '.join(filter(None, (extra.get('address'), town and town[0], region_of(extra['lat'], extra['lon'])))),
                         free=False, web='', phone='')
            places.append(place)
        place['note'] = extra['note']
        place['web'] = place['web'] or extra['source']
        for idea in extra['ideas']:
            default = next(iter(place['exact'].values()), MID)
            place['exact'][idea] = extra.get('price', default)
            place['similar'].pop(idea, None)

    # Compact rows keep the file small: see src/places.ts for the reader.
    rows = []
    for p in sorted(places, key=lambda p: (p['name'], p['lat'])):
        links = [[ideas.index(i), price, 0] for i, price in p['exact'].items()] + \
                [[ideas.index(i), price, 1] for i, price in p['similar'].items()]
        rows.append([p['name'], p['lat'], p['lon'], p['area'], [n for link in links for n in link],
                     int(p['free']), p['web'], p['phone'], p['note']])
    out = ROOT / 'src/data/ghana.json'
    out.write_text(json.dumps({'date': data_date, 'ideas': ideas, 'places': rows, 'towns': [list(t) for t in towns]},
                              ensure_ascii=False, separators=(',', ':')))

    print(f'{len(rows)} places, {len(towns)} towns, {len(regions)} regions, {out.stat().st_size // 1024} KB')
    counts = Counter((i, s) for p in places for s in ('exact', 'similar') for i in p[s])
    for idea in ideas:
        names = [p['name'] for p in places if idea in p['exact']]
        print(f"{idea:17}{counts[(idea, 'exact')]:6}{counts[(idea, 'similar')]:6}  {'; '.join(names[:: max(1, len(names) // 7)][:7])}")


if __name__ == '__main__':
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2])
