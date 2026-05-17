import { useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { useJsApiLoader, Autocomplete } from "@react-google-maps/api";

export type PlaceValue = {
  text: string;
  place_id?: string;
  lat?: number;
  lng?: number;
};

const LIBS: ("places")[] = ["places"];
const API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;

export function PlacesAutocomplete({
  value,
  onChange,
  placeholder = "Search a place…",
}: {
  value: PlaceValue;
  onChange: (v: PlaceValue) => void;
  placeholder?: string;
}) {
  // If no API key, fall back to a plain text input so the form still works.
  if (!API_KEY) {
    return (
      <Input
        value={value.text}
        onChange={(e) => onChange({ text: e.target.value })}
        placeholder={placeholder}
      />
    );
  }
  return <LoadedAutocomplete value={value} onChange={onChange} placeholder={placeholder} />;
}

function LoadedAutocomplete({
  value, onChange, placeholder,
}: { value: PlaceValue; onChange: (v: PlaceValue) => void; placeholder: string }) {
  const { isLoaded } = useJsApiLoader({ googleMapsApiKey: API_KEY!, libraries: LIBS });
  const acRef = useRef<google.maps.places.Autocomplete | null>(null);
  const [text, setText] = useState(value.text);

  if (!isLoaded) {
    return <Input value={text} onChange={(e) => { setText(e.target.value); onChange({ text: e.target.value }); }} placeholder={placeholder} />;
  }

  return (
    <Autocomplete
      onLoad={(ac) => { acRef.current = ac; }}
      onPlaceChanged={() => {
        const p = acRef.current?.getPlace();
        if (!p) return;
        const next: PlaceValue = {
          text: p.formatted_address ?? p.name ?? text,
          place_id: p.place_id,
          lat: p.geometry?.location?.lat(),
          lng: p.geometry?.location?.lng(),
        };
        setText(next.text);
        onChange(next);
      }}
    >
      <Input
        value={text}
        onChange={(e) => { setText(e.target.value); onChange({ text: e.target.value }); }}
        placeholder={placeholder}
      />
    </Autocomplete>
  );
}
