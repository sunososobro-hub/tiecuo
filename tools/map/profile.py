"""Adds what our map needs to StreetsProfile.java before planetiler is built (run by .github/workflows/map.yml):
  traffic lights (#212)  layer point, type trafficSignals, zoom 16
  supplies (#80)         layer supply, one point per shop, hospital, ... (the centre of an area), zoom 14
  harbours (#655)        layer harbour, areas: harbourBasin is the water the boats lie in, harbourLand a port, quay or breakwater (harbourType says which, with its surface tag), zoom 16
  shop buildings (#243)  layer shops, one point per shop, eatery, bank, station, ..., zoom 14
  sea barriers (#1081)   layer seaBarrier, zoom 16: seaBreakwater (lines), seaGroyne (lines and areas), seaWall (lines). Ways of seaGroyne and seaWall only when listed in the file of -Dtiecuo.seawalls (seawalls.py)
  bridges (#686)          layer bridge, zoom 16: every way of a road or railway with bridge=*, its OSM layer and width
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
    processSeaBarrier(sourceFeature, features);
    processBridge(sourceFeature, features);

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

  private static final java.util.Set<Long> BY_THE_SEA = readByTheSea();

  private static java.util.Set<Long> readByTheSea() {
    var path = System.getProperty("tiecuo.seawalls");
    if (path == null) {
      return java.util.Set.of();
    }
    try (var lines = java.nio.file.Files.lines(Path.of(path))) {
      return lines.map(Long::parseLong).collect(java.util.stream.Collectors.toSet());
    } catch (java.io.IOException e) {
      throw new java.io.UncheckedIOException(e);
    }
  }

  // Walls against the sea, mostly drawn as lines. A layer and types of their own: a game that does not know them passes over them
  private static void processSeaBarrier(SourceFeature sourceFeature, FeatureCollector features) {
    if (!(sourceFeature instanceof OsmSourceFeature osmFeature)) {
      return;
    }

    boolean isArea = sourceFeature.canBePolygon();
    boolean isWay = osmFeature.originalElement() instanceof OsmElement.Way;
    String type;

    if (sourceFeature.hasTag("man_made", "breakwater")) {
      if (isArea) {
        return;   // in layer harbour already: not twice
      }
      type = "seaBreakwater";
    } else if (sourceFeature.hasTag("man_made", "groyne")) {
      if (isWay && !BY_THE_SEA.contains(sourceFeature.id())) {
        return;   // of a river
      }
      type = "seaGroyne";
    } else if (isWay && BY_THE_SEA.contains(sourceFeature.id())) {
      type = "seaWall";
      isArea = false;
    } else {
      return;
    }

    if (!isArea && !sourceFeature.canBeLine()) {
      return;
    }

    var feature = (isArea ? features.polygon("seaBarrier") : features.line("seaBarrier"))
      .setAttr("type", type)
      .setAttr("width", StreetsUtils.getWidth(sourceFeature))
      .setAttr("surface", sourceFeature.getTag("surface"))
      .setAttr("material", sourceFeature.getTag("material"));

    setCommonFeatureParams(feature, sourceFeature);
    // 76 m, as the harbour: what stands along it reaches over to the next tile
    feature.setBufferPixels(32);
  }

  // Roads and railways in the air. The road itself stays in its own layer: this one only says which ways are bridges
  // (by osmId), so a game that does not know it passes over it
  private static void processBridge(SourceFeature sourceFeature, FeatureCollector features) {
    if (!(sourceFeature instanceof OsmSourceFeature) || !sourceFeature.canBeLine() || !sourceFeature.hasTag("bridge") ||
      sourceFeature.hasTag("bridge", "no") || !(sourceFeature.hasTag("highway") || sourceFeature.hasTag("railway"))) {
      return;
    }

    var feature = features.line("bridge")
      .setAttr("type", "bridge")
      .setAttr("bridge", sourceFeature.getTag("bridge"))
      .setAttr("highway", sourceFeature.getTag("highway"))
      .setAttr("railway", sourceFeature.getTag("railway"))
      .setAttr("layer", sourceFeature.getLong("layer"))
      .setAttr("width", StreetsUtils.getWidth(sourceFeature));

    setCommonFeatureParams(feature, sourceFeature);
    // a footbridge over a ditch is a few metres long: kept all the same
    feature.setZoomRange(16, 16).setMinPixelSize(0).setBufferPixels(32);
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
