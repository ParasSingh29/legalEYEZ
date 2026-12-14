from typing import Any, Dict, List, Optional
import httpx
from src.core.config import settings

FALLBACK_AUTHORITIES: List[Dict[str, Any]] = [
    {
        "name": "National Emergency Response (Police / Medical)",
        "type": "Police Station",
        "distance": "Emergency Dispatch",
        "address": "Pan-India Toll-Free Emergency Response (Dial 112)",
        "phone": "112",
        "directions_url": "https://www.openstreetmap.org/search?query=police%20station%20India",
    },
    {
        "name": "National Cyber Crime Helpline & Cell",
        "type": "Cyber Cell",
        "distance": "24x7 Desk",
        "address": "National Cyber Crime Reporting Portal (cybercrime.gov.in)",
        "phone": "1930",
        "directions_url": "https://www.openstreetmap.org/search?query=cyber%20crime%20police%20station%20India",
    },
    {
        "name": "District Legal Services Authority (NALSA)",
        "type": "Legal Aid",
        "distance": "Nearest Court Complex",
        "address": "Free Legal Aid Desk — District Court Complex",
        "phone": "15100",
        "directions_url": "https://www.openstreetmap.org/search?query=district%20court%20India",
    },
]


async def find_nearest_authorities(
    latitude: Optional[float] = None,
    longitude: Optional[float] = None,
) -> List[Dict[str, Any]]:
    """
    Section 3.1 & 3.7 GIS proximity routing:
    Queries OpenStreetMap Overpass API for nearby police stations, courthouses,
    and legal-aid / lawyer offices when coordinates are supplied, with fast fallback.
    """
    if latitude is None or longitude is None:
        return FALLBACK_AUTHORITIES

    query = (
        f"[out:json][timeout:2];"
        f"("
        f'node["amenity"="police"](around:5000,{latitude},{longitude});'
        f'node["amenity"="courthouse"](around:8000,{latitude},{longitude});'
        f'node["office"="lawyer"](around:6000,{latitude},{longitude});'
        f");out center 5;"
    )
    try:
        async with httpx.AsyncClient(timeout=2.0) as client:
            resp = await client.post(settings.OVERPASS_URL, data={"data": query})
            if resp.status_code == 200:
                elements = resp.json().get("elements", [])
                authorities: List[Dict[str, Any]] = []
                for el in elements[:4]:
                    tags = el.get("tags", {})
                    lat = el.get("lat") or el.get("center", {}).get("lat")
                    lon = el.get("lon") or el.get("center", {}).get("lon")
                    if lat is None or lon is None:
                        continue
                    amenity = tags.get("amenity") or tags.get("office") or "authority"
                    name = tags.get("name") or f"Nearest {amenity.title()}"
                    address_parts = [tags.get("addr:street"), tags.get("addr:city")]
                    address = ", ".join(p for p in address_parts if p) or f"Lat {lat:.4f}, Lon {lon:.4f}"
                    authorities.append({
                        "name": name,
                        "type": amenity.title(),
                        "distance": "Nearby (<5 km)",
                        "address": address,
                        "phone": tags.get("phone") or ("112" if amenity == "police" else "15100"),
                        "directions_url": (
                            f"https://www.openstreetmap.org/directions?engine=fossgis_osrm_car"
                            f"&route={latitude}%2C{longitude}%3B{lat}%2C{lon}"
                        ),
                    })
                if authorities:
                    return authorities
    except Exception:
        pass

    return FALLBACK_AUTHORITIES
