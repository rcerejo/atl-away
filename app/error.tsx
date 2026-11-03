'use client';
export default function ErrorPage({reset}:{error:Error;reset:()=>void}){
 return <main className="standalone-state"><span className="eyebrow blue">ATL / AWAY</span><h1>This page needs a fresh start.</h1><p>Your saved preferences and trips are stored separately. Try loading the page again.</p><button className="primary-button" onClick={reset}>Try again</button><a className="text-button" href="/">Back to flight search</a></main>;
}
