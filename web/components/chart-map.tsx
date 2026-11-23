"use client";
import {useEffect} from 'react';
import {CityMap} from './map/city-map';
import {fromGeo,toGeo} from '@/lib/city-types';
import type {ReportSummary,Camera,AnalysisCamera,PublicRecommendation} from '@/lib/api';
import '@/styles/city.css';
export type MapProps = {
  reports: ReportSummary[];
  cameras: Camera[];
  selected: ReportSummary | null;
  ranking: AnalysisCamera[];
  draft: [number, number] | null;
  picking: boolean;
  showPublic: boolean;
  onPick: (point: [number, number]) => void;
  onSelect: (reportId: string) => void;
  onPublicCount?: (count: { shown: number; total: number } | null) => void;
  recommended?: PublicRecommendation[];
};
export default function ChartMap(props:MapProps){
 useEffect(()=>{props.onPublicCount?.({shown:props.cameras.length,total:props.cameras.length})},[props.cameras.length,props.onPublicCount]);
 const point=(latitude:number,longitude:number)=>{const [x,z]=fromGeo(latitude,longitude);return {x,z}};
 const chosen=props.draft?point(...props.draft):props.selected?point(props.selected.latitude,props.selected.longitude):null;
 return <div className="h-full min-h-[350px]" style={{height:'100%',position:'relative'}}><CityMap cameras={props.cameras.filter(c=>c.latitude!==null&&c.longitude!==null).map(c=>({...point(c.latitude!,c.longitude!),id:c.id,label:c.name}))} points={props.reports.map(r=>({...point(r.latitude,r.longitude),id:r.report_id,label:r.description}))} selectedPoint={chosen} radius={props.selected?.radius_m||0} onPick={props.picking?(x,z)=>props.onPick(toGeo(x,z)):undefined} onSelect={props.onSelect}/></div>
}
