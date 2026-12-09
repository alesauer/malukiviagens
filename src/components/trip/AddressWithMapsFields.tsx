import { useState } from "react";
import { Loader2, MapPin } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { geocodeToGoogleMapsUrl } from "@/lib/maps-geocode";

type Props = {
  addressLabel: string;
  address: string;
  mapsUrl: string;
  onAddressChange: (value: string) => void;
  onMapsUrlChange: (value: string) => void;
  destinationHint?: string | null | undefined;
  addressId?: string;
  mapsId?: string;
};

/** Address + Google Maps link pair with free OpenStreetMap Nominatim geocoding. */
export function AddressWithMapsFields({
  addressLabel,
  address,
  mapsUrl,
  onAddressChange,
  onMapsUrlChange,
  destinationHint,
  addressId = "res-address",
  mapsId = "res-maps-url",
}: Props) {
  const [geocoding, setGeocoding] = useState(false);

  async function handleGenerate(silent = false) {
    const clean = address.trim();
    if (!clean) {
      if (!silent) toast.error("Informe o endereço primeiro.");
      return;
    }
    setGeocoding(true);
    try {
      const res = await geocodeToGoogleMapsUrl(clean, destinationHint);
      if (res.url) {
        onMapsUrlChange(res.url);
        if (!silent) {
          toast.success(
            res.exact
              ? `Link gerado${res.displayName ? `: ${res.displayName}` : " com coordenadas exatas!"}`
              : "Local não pinado com precisão no mapa aberto — gerado link de busca direta no Google Maps!",
          );
        }
      }
    } finally {
      setGeocoding(false);
    }
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div className="space-y-1.5">
        <Label htmlFor={addressId}>{addressLabel}</Label>
        <Input
          id={addressId}
          value={address}
          onChange={(e) => onAddressChange(e.target.value)}
          onBlur={() => {
            if (address.trim() && !mapsUrl.trim()) {
              void handleGenerate(true);
            }
          }}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={mapsId}>Link Maps</Label>
        <div className="flex gap-1.5">
          <Input
            id={mapsId}
            placeholder="https://maps.google.com/..."
            value={mapsUrl}
            onChange={(e) => onMapsUrlChange(e.target.value)}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={geocoding || !address.trim()}
            onClick={() => void handleGenerate(false)}
            title="Gerar link do Google Maps a partir do endereço"
            className="shrink-0 h-9 px-2.5 text-xs gap-1"
          >
            {geocoding ? <Loader2 className="size-3.5 animate-spin" /> : <MapPin className="size-3.5 text-primary" />}
            Gerar
          </Button>
        </div>
      </div>
    </div>
  );
}
