"""Adds what our map needs to StreetsProfile.java before planetiler is built (run by .github/workflows/map.yml):
  traffic lights (#212)  layer point, type trafficSignals, zoom 16
  supplies (#80)         layer supply, one point per shop, hospital, ... (the centre of an area), zoom 14
  harbours (#655)        layer harbour, areas: harbourBasin is the water the boats lie in, harbourLand a port, quay or breakwater (harbourType says which, with its surface tag), zoom 16
  shop buildings (#243)  layer shops, one point per shop, eatery, bank, station, ..., zoom 14
  python3 tools/map/profile.py <path of StreetsProfile.java>"""
import sys

SIGNALS = '''    if (sourceFeature.hasTag("highway", "traffic_signals")) {
      var feature = features.point("point")
        .setAttr("type", "trafficSignals");

      setCommonFeatureParams(feature, sourceFeature);
      return;
    }

    if (sourceFeature.hasTag("highway", "bus_stop")) {'''

CALL = '''    processSupply(sourceFeature, features);
    processShops(sourceFeature, features);
    processHarbour(sourceFeature, features);

    if (StreetsUtils.isUnderground(sourceFeature)) {'''

# the same places the game asked Overpass for; the names tell the two big chains apart
SUPPLY = '''  private static void processSupply(SourceFeature sourceFeature, FeatureCollector features) {
    if (!(sourceFeature instanceof OsmSourceFeature) || !(
      sourceFeature.hasTag("amenity", "hospital", "clinic", "police", "school", "pharmacy", "drinking_water", "marketplace") ||
      (sourceFeature.hasTag("amenity", "fast_food") &&
        String.valueOf(sourceFeature.getTag("cuisine")).contains("breakfast")) ||
      sourceFeature.hasTag("shop", "convenience", "supermarket", "hardware", "doityourself", "grocery", "general") ||
      sourceFeature.hasTag("landuse", "military") ||
      sourceFeature.hasTag("natural", "spring") ||
      sourceFeature.hasTag("man_made", "water_well"))) {
      return;
    }

    var feature = features.centroid("supply");

    for (var key : new String[]{"amenity", "cuisine", "shop", "landuse", "natural", "man_made", "name", "name:en", "brand", "brand:en", "operator"}) {
      feature.setAttr(key, sourceFeature.getTag(key));
    }

    setCommonFeatureParams(feature, sourceFeature);
    feature.setZoomRange(14, 14).setBufferPixels(0);
  }

  private static void processShops(SourceFeature sourceFeature, FeatureCollector features) {
    if (!(sourceFeature instanceof OsmSourceFeature) || !(
      sourceFeature.hasTag("amenity", "cafe", "fast_food", "restaurant", "food_court", "fuel", "post_office", "bank", "fire_station") ||
      sourceFeature.hasTag("railway", "station", "halt", "subway_entrance") ||
      sourceFeature.hasTag("shop"))) {
      return;
    }

    var feature = features.centroid("shops");

    for (var key : new String[]{"amenity", "cuisine", "shop", "railway", "station", "name", "name:en", "brand", "brand:en", "operator"}) {
      feature.setAttr(key, sourceFeature.getTag(key));
    }

    setCommonFeatureParams(feature, sourceFeature);
    feature.setZoomRange(14, 14).setBufferPixels(0);
  }

  // The water itself is in layer water as before, but there it is one with ponds and the sea
  private static void processHarbour(SourceFeature sourceFeature, FeatureCollector features) {
    if (!(sourceFeature instanceof OsmSourceFeature) || !sourceFeature.canBePolygon()) {
      return;
    }

    boolean isPort = sourceFeature.hasTag("landuse", "harbour", "port") || sourceFeature.hasTag("industrial", "port");
    boolean isBasin = sourceFeature.hasTag("leisure", "marina") || sourceFeature.hasTag("water", "harbour") ||
      sourceFeature.hasTag("seamark:type", "harbour") || (isPort && StreetsUtils.isWater(sourceFeature));

    if (!isBasin && !isPort && !sourceFeature.hasTag("man_made", "breakwater", "quay")) {
      return;
    }

    var feature = features.polygon("harbour")
      .setAttr("type", isBasin ? "harbourBasin" : "harbourLand");

    // a breakwater inside a port is still a breakwater (#1018)
    if (!isBasin) {
      feature.setAttr("harbourType", sourceFeature.hasTag("man_made", "breakwater") ? "breakwater" :
        sourceFeature.hasTag("man_made", "quay") ? "quay" : "port");
      feature.setAttr("surface", sourceFeature.getTag("surface"));
    }

    setCommonFeatureParams(feature, sourceFeature);
    // 76 m: the quay of a basin on the next tile reaches over here
    feature.setBufferPixels(32);
  }

  @Override
  public void processFeature('''

path = sys.argv[1]
with open(path, encoding='utf-8') as f:
    source = f.read()
for old, new in [('    if (sourceFeature.hasTag("highway", "bus_stop")) {', SIGNALS),
                 ('    if (StreetsUtils.isUnderground(sourceFeature)) {', CALL),
                 ('  @Override\n  public void processFeature(', SUPPLY)]:
    if source.count(old) != 1:
        sys.exit(f'FAIL {path} no longer has this exactly once: {old}')
    source = source.replace(old, new)
with open(path, 'w', encoding='utf-8') as f:
    f.write(source)
