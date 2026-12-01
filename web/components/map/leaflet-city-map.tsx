"use client";

import "leaflet/dist/leaflet.css";
import {
  CRS,
  DomEvent,
  divIcon,
  type LatLngBoundsExpression,
  type LatLngTuple,
} from "leaflet";
import { useEffect, useRef, useState } from "react";
import {
  Circle,
  CircleMarker,
  MapContainer,
  Marker,
  Polyline,
  Popup,
  SVGOverlay,
  Tooltip,
  useMap,
  useMapEvents,
} from "react-leaflet";
import { CityMapArtwork, SURROUND_LIMIT } from "./city-map-artwork";
import type { CityMapProps, MapPoint } from "./city-map";

const CITY_BOUNDS: LatLngBoundsExpression = [
  [-210, -250],
  [210, 250],
];
const ART_BOUNDS: LatLngBoundsExpression = [
  [-650, -800],
  [650, 800],
];
// How far the map may pan: the drawn surroundings. Zooming out stops at the 3D city (CITY_BOUNDS).
const VIEW_LIMIT: LatLngBoundsExpression = [
  [-SURROUND_LIMIT.z1, SURROUND_LIMIT.x0],
  [-SURROUND_LIMIT.z0, SURROUND_LIMIT.x1],
];
const OVERLAY = {
  viewBox: "-800 -650 1600 1300",
  role: "img",
  "aria-label": "해온동 도시 지도",
};
const reportIcon = divIcon({
  className: "",
  html: '<span data-marker="report" class="city-report-dot"></span>',
  iconSize: [14, 14],
});
const selectedReportIcon = divIcon({
  className: "",
  html: '<span data-marker="report" class="city-report-dot active"></span>',
  iconSize: [20, 20],
});
const position = ({ x, z }: MapPoint): LatLngTuple => [-z, x];

function fitCity(map: ReturnType<typeof useMap>) {
  map.fitBounds(CITY_BOUNDS, { padding: [14, 14], animate: false });
}

function MapBehavior({
  player,
  selectedPoint,
  radius = 0,
  fitReport,
  inset,
  centerPin,
  onPick,
  followPlayer,
  fullExtent,
}: CityMapProps) {
  const map = useMap();
  const x = selectedPoint?.x;
  const z = selectedPoint?.z;
  const selectedId = selectedPoint?.id;
  const playerX = player?.x;
  const playerZ = player?.z;
  const fitted = useRef(false);
  const lastFitId = useRef<string | undefined>(undefined);
  const left = inset?.left ?? 0;
  const right = inset?.right ?? 0;

  useEffect(() => {
    const container = map.getContainer();
    // Zooming out stops once the drawn surroundings fill the view.
    // Zooming out stops once the whole 3D city fits; map labels keep one on-screen size at any zoom.
    const limitZoom = () =>
      map.setMinZoom(fullExtent ? map.getBoundsZoom(VIEW_LIMIT, true) : map.getBoundsZoom(CITY_BOUNDS, false));
    const scaleLabels = () => container.style.setProperty("--map-unit", String(2 ** map.getZoom()));
    limitZoom();
    scaleLabels();
    map.on("zoomend", scaleLabels);
    const observer = new ResizeObserver(() => {
      map.invalidateSize({ pan: false });
      limitZoom();
    });
    observer.observe(container);
    return () => {
      observer.disconnect();
      map.off("zoomend", scaleLabels);
    };
  }, [map, fullExtent]);

  useEffect(() => {
    if (followPlayer && playerX !== undefined && playerZ !== undefined) {
      map.panTo([-playerZ, playerX], { animate: false });
    }
  }, [followPlayer, map, playerX, playerZ]);

  useEffect(() => {
    if (!fitReport || x === undefined || z === undefined || radius <= 0) return;
    const margin = radius * 1.25;
    const bounds: LatLngBoundsExpression = [
      [-z - margin, x - margin],
      [-z + margin, x + margin],
    ];
    // Panels only float over the map on wide screens; below that they stack under it.
    const wide = map.getSize().x > 900;
    const options = {
      paddingTopLeft: [24 + (wide ? left : 0), 24] as [number, number],
      paddingBottomRight: [24 + (wide ? right : 0), 24] as [number, number],
      maxZoom: 2.5,
    };
    if (
      fitted.current &&
      lastFitId.current !== selectedId &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      map.flyToBounds(bounds, { ...options, duration: 0.5 });
    } else {
      map.fitBounds(bounds, { ...options, animate: false });
    }
    fitted.current = true;
    lastFitId.current = selectedId;
  }, [fitReport, map, radius, selectedId, x, z, left, right]);

  useMapEvents({
    click(event) {
      if (centerPin) map.panTo(event.latlng, { animate: false });
      else onPick?.(event.latlng.lng, -event.latlng.lat);
    },
    move() {
      if (!centerPin) return;
      const center = map.getCenter();
      onPick?.(center.lng, -center.lat);
    },
  });

  return (
    <>
      {centerPin && selectedPoint && radius > 0 && (
        <Circle
          center={position(selectedPoint)}
          radius={radius}
          interactive={false}
          pathOptions={{
            color: "#C4470A",
            weight: 1.5,
            dashArray: "6 6",
            fillOpacity: 0.07,
          }}
        />
      )}
      {!followPlayer && (
        <div
          className="map-zoom"
          ref={(element) => {
            if (element) DomEvent.disableClickPropagation(element);
          }}
        >
          <button
            type="button"
            aria-label="지도 확대"
            title="지도 확대"
            onClick={() => map.zoomIn()}
          >
            ＋
          </button>
          <button
            type="button"
            aria-label="지도 축소"
            title="지도 축소"
            onClick={() => map.zoomOut()}
          >
            −
          </button>
          {player ? (
            <button
              type="button"
              aria-label="내 위치로"
              title="내 위치로"
              onClick={() => {
                map.panTo(position(player), { animate: false });
                if (centerPin) onPick?.(player.x, player.z);
              }}
            >
              ◎
            </button>
          ) : (
            <button
              type="button"
              aria-label="전체 지도"
              title="전체 지도"
              onClick={() => fitCity(map)}
            >
              ⌂
            </button>
          )}
        </div>
      )}
    </>
  );
}

export default function LeafletCityMap(props: CityMapProps) {
  // Next may deactivate and reattach a route. React Leaflet needs a fresh map after removal.
  const [generation, setGeneration] = useState(0);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the effect marks the route visible
    setGeneration((value) => value + 1);
  }, []);
  return (
    <div className={`city-map-wrap${props.dark ? " city-map-dark" : ""}`}>
      {generation > 0 && <MapView key={generation} {...props} />}
    </div>
  );
}

function MapView(props: CityMapProps) {
  const {
    player,
    selectedPoint,
    radius = 0,
    dark = false,
    points = [],
    cameras = [],
    rankedCameras = [],
    followPlayer,
    centerPin,
    onSelect,
    onPick,
  } = props;
  const focus = centerPin ? selectedPoint : followPlayer ? player : undefined;

  return (
    <>
      <MapContainer
        className={`city-map-layer${onPick && !centerPin ? " city-map-picking" : ""}`}
        crs={CRS.Simple}
        bounds={focus ? undefined : CITY_BOUNDS}
        boundsOptions={{ padding: [14, 14] }}
        center={focus ? position(focus) : undefined}
        zoom={focus ? (centerPin ? 1 : 0.4) : undefined}
        zoomSnap={0.1}
        zoomDelta={0.5}
        minZoom={-5}
        maxZoom={4}
        maxBounds={props.cityOnly ? CITY_BOUNDS : VIEW_LIMIT}
        maxBoundsViscosity={1}
        zoomControl={false}
        attributionControl={false}
        dragging={!followPlayer}
        scrollWheelZoom={!followPlayer}
        doubleClickZoom={!followPlayer}
        boxZoom={!followPlayer}
        keyboard={!followPlayer}
        touchZoom={!followPlayer}
      >
        <SVGOverlay bounds={ART_BOUNDS} attributes={OVERLAY}>
          <CityMapArtwork dark={dark} />
        </SVGOverlay>
        <MapBehavior {...props} />
        {selectedPoint && !centerPin && radius > 0 && (
          <Circle
            center={position(selectedPoint)}
            radius={radius}
            interactive={false}
            pathOptions={{
              color: "#C4470A",
              weight: 1.5,
              dashArray: "6 6",
              fillOpacity: 0.07,
            }}
          />
        )}
        {cameras.map((camera) => (
          <CircleMarker
            key={camera.id}
            center={position(camera)}
            radius={3}
            pathOptions={{
              color: "white",
              weight: 1,
              fillColor: "#0D7F81",
              fillOpacity: 1,
            }}
            bubblingMouseEvents={false}
          >
            <Tooltip>{camera.label || camera.id}</Tooltip>
          </CircleMarker>
        ))}
        {selectedPoint &&
          rankedCameras.map((camera) => {
            const color = camera.chosen ? "#e2580b" : "#4b6271";
            return (
              <Polyline
                key={camera.id}
                positions={[position(selectedPoint), position(camera)]}
                interactive={false}
                pathOptions={{
                  color,
                  weight: camera.chosen ? 3 : 1,
                  dashArray: camera.chosen ? undefined : "3 5",
                }}
              />
            );
          })}
        {rankedCameras.map((camera) => (
          <Marker
            key={camera.id}
            position={position(camera)}
            title={camera.label || camera.id}
            icon={divIcon({
              className: "",
              iconSize: [22, 22],
              html: `<span data-marker="ranked-camera" class="rec-pin${camera.chosen ? " top" : ""}">${camera.rank ?? "•"}</span>`,
            })}
          >
            <Tooltip>{camera.label || camera.id}</Tooltip>
            <Popup>
              <strong>{camera.label || camera.id}</strong>
              {camera.details?.map((detail, index) => (
                <div key={index}>{detail}</div>
              ))}
            </Popup>
          </Marker>
        ))}
        {points.map((point, index) => (
          <Marker
            key={point.id || index}
            position={position(point)}
            icon={
              point.id && point.id === selectedPoint?.id
                ? selectedReportIcon
                : reportIcon
            }
            title={point.label || "접수된 신고"}
            eventHandlers={
              point.id && onSelect
                ? { click: () => onSelect(point.id!) }
                : undefined
            }
          >
            <Tooltip>{point.label || "접수된 신고"}</Tooltip>
            {!onSelect && <Popup>{point.label || "접수된 신고"}</Popup>}
          </Marker>
        ))}
        {player && !centerPin && (
          <CircleMarker
            center={position(player)}
            radius={6}
            pathOptions={{
              color: "white",
              weight: 2,
              fillColor: dark ? "#C4470A" : "#0F2A3D",
              fillOpacity: 1,
            }}
            interactive={false}
          />
        )}
        {onPick && !centerPin && selectedPoint && (
          <CircleMarker
            center={position(selectedPoint)}
            radius={6}
            pathOptions={{
              color: "white",
              weight: 2,
              fillColor: "#e2580b",
              fillOpacity: 1,
            }}
            interactive={false}
          />
        )}
        {centerPin && (
          <span className="city-map-center-pin" aria-hidden="true" />
        )}
      </MapContainer>
      {!followPlayer && (
        <span className="map-north" aria-hidden="true">
          N ↑
        </span>
      )}
    </>
  );
}
