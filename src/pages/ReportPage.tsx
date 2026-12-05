import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, Crosshair, ImagePlus, MapPin, Upload } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { CivicMapView } from '../components/CivicMapView';
import { createIssue } from '../lib/firestore';
import { compressImageToDataUri, reverseGeocode } from '../lib/utils';
import { ISSUE_CATEGORIES, type IssueCategory } from '../types/models';

function LocationPickerMap({
  lat,
  lng,
  onPick,
}: {
  lat: number;
  lng: number;
  onPick: (lat: number, lng: number) => void;
}) {
  const controlsRef = useRef<{ panTo: (lat: number, lng: number, zoom?: number) => void } | null>(
    null,
  );
  const latestCoordsRef = useRef({ lat, lng });
  latestCoordsRef.current = { lat, lng };

  const markers = useMemo(
    () => [{ id: 'pick-pin', lat, lng, color: '#006874', selected: true }],
    [lat, lng],
  );

  useEffect(() => {
    controlsRef.current?.panTo(lat, lng);
  }, [lat, lng]);

  return (
    <CivicMapView
      center={{ lat, lng }}
      zoom={15}
      markers={markers}
      onMapClick={onPick}
      onReady={(c) => {
        controlsRef.current = c;
        c.panTo(latestCoordsRef.current.lat, latestCoordsRef.current.lng);
      }}
      className="h-full w-full"
    />
  );
}

export function ReportPage() {
  const { profile } = useAuth();
  const navigate = useNavigate();

  const titleId = useId();
  const descId = useId();
  const addressId = useId();
  const photoId = useId();

  const [photoDataUri, setPhotoDataUri] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [compressing, setCompressing] = useState(false);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<IssueCategory>('Road');
  const [address, setAddress] = useState('');
  const [lat, setLat] = useState(13.0827);
  const [lng, setLng] = useState(80.2707);
  const [locating, setLocating] = useState(false);
  const [locationNotice, setLocationNotice] = useState<string | null>(null);

  const [touched, setTouched] = useState<{ title?: boolean; description?: boolean }>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const titleRef = useRef<HTMLInputElement>(null);
  const descRef = useRef<HTMLTextAreaElement>(null);
  const photoBoxRef = useRef<HTMLDivElement>(null);
  const geocodeSeqRef = useRef(0);
  const autoLocatedRef = useRef(false);

  const updateLocation = async (nextLat: number, nextLng: number) => {
    const seq = ++geocodeSeqRef.current;
    setLat(nextLat);
    setLng(nextLng);
    setLocationNotice(null);
    const coordsLabel = `${nextLat.toFixed(5)}, ${nextLng.toFixed(5)}`;
    setAddress(coordsLabel);
    const resolved = await reverseGeocode(nextLat, nextLng);
    if (resolved && seq === geocodeSeqRef.current) {
      setAddress(resolved);
    }
  };

  const detectCurrentLocation = () => {
    if (!navigator.geolocation) {
      setLocationNotice('Location unavailable — tap the map to pin.');
      return;
    }
    setLocating(true);
    setLocationNotice(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        await updateLocation(pos.coords.latitude, pos.coords.longitude);
        setLocating(false);
      },
      () => {
        setLocating(false);
        setLocationNotice('Could not get GPS — tap the map to pin.');
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  useEffect(() => {
    if (profile && !autoLocatedRef.current && !address) {
      autoLocatedRef.current = true;
      detectCurrentLocation();
    }
  }, [profile]);

  const handleFileChange = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setPhotoError('Choose an image (JPEG, PNG, or WebP).');
      return;
    }
    setCompressing(true);
    setPhotoError(null);
    try {
      const dataUri = await compressImageToDataUri(file, 1024, 200_000);
      setPhotoDataUri(dataUri);
    } catch {
      setPhotoError('Could not read the selected photo.');
    } finally {
      setCompressing(false);
    }
  };

  if (!profile) return null;

  const titleTrimmed = title.trim();
  const effectiveDesc = description.trim() || titleTrimmed;
  const titleError =
    touched.title && (titleTrimmed.length < 3 || titleTrimmed.length > 100)
      ? 'Title must be 3–100 characters.'
      : null;
  const descError =
    touched.description && effectiveDesc.length < 5
      ? 'Add at least 5 characters.'
      : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched({ title: true, description: true });
    setSubmitError(null);

    if (!photoDataUri) {
      setPhotoError('Attach a photo of the issue.');
      setSubmitError('Attach a photo of the issue before submitting.');
      photoBoxRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (titleTrimmed.length < 3 || titleTrimmed.length > 100) {
      titleRef.current?.focus();
      return;
    }
    if (effectiveDesc.length < 5) {
      descRef.current?.focus();
      return;
    }

    setSubmitting(true);
    try {
      const ticketId = await createIssue({
        user: profile,
        title: titleTrimmed,
        description: effectiveDesc,
        category,
        locationName: address.trim() || `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
        latitude: lat,
        longitude: lng,
        photoDataUri,
      });
      navigate(`/issue/${encodeURIComponent(ticketId)}`);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Failed to post issue. Try again.');
      setSubmitting(false);
    }
  };

  return (
    <div className="lg:h-dvh lg:overflow-hidden lg:w-full lg:max-w-[1600px] lg:mx-auto p-4 sm:p-5 xl:p-6">
      {/*
        Calm 16:9 Bento Studio Form (>= 1024px) — matches IssueDetailPage aesthetic:
        - Left (7/12):  Row 1 (0.95fr) Full-Bleed Photo Tile
                        Row 2 (1.05fr) Full-Bleed Interactive Map Tile + Floating Locate & Address Bar
        - Right (5/12): Full-Height Borderless Report Details & Submit Tile (perfect top & bottom alignment)
      */}
      <form
        onSubmit={handleSubmit}
        noValidate
        className="flex flex-col gap-5 lg:h-full lg:min-h-0 lg:grid lg:grid-cols-12 lg:grid-rows-[minmax(0,1fr)] lg:gap-5"
      >
        {/* LEFT COLUMN (7 cols): Photo Bento + Location Map Bento */}
        <div className="flex flex-col gap-5 min-w-0 lg:col-span-7 lg:h-full lg:min-h-0 lg:grid lg:grid-rows-[minmax(0,0.95fr)_minmax(0,1.05fr)] lg:gap-5">
          {/* BENTO 1: Photo Capture / Upload Tile */}
          <div
            ref={photoBoxRef}
            className="relative flex flex-col min-h-[220px] sm:min-h-[260px] lg:min-h-0 lg:h-full"
          >
            <input
              id={photoId}
              name="photo"
              type="file"
              accept="image/*"
              className="visually-hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                handleFileChange(file);
              }}
            />
            <label
              htmlFor={photoId}
              className="relative flex-1 rounded-[28px] overflow-hidden cursor-pointer flex items-center justify-center transition-opacity hover:opacity-95"
              style={{
                backgroundColor: 'var(--surface-low)',
                outline: photoError ? '2px solid var(--error)' : 'none',
              }}
            >
              {photoDataUri ? (
                <>
                  <img
                    src={photoDataUri}
                    alt="Selected issue preview"
                    className="absolute inset-0 h-full w-full object-cover"
                  />
                  {photoError && (
                    <span
                      role="alert"
                      className="absolute top-3.5 inset-x-3.5 z-10 rounded-2xl px-3 py-2 text-xs font-medium text-center backdrop-blur-md"
                      style={{
                        backgroundColor: 'var(--error-container)',
                        color: 'var(--on-error-container)',
                      }}
                    >
                      {photoError}
                    </span>
                  )}
                  <span className="absolute bottom-3.5 right-3.5 z-10 inline-flex items-center gap-1.5 rounded-full bg-black/62 text-white px-3.5 py-1.5 text-xs font-medium backdrop-blur-md">
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    {compressing ? 'Optimizing…' : 'Change'}
                  </span>
                </>
              ) : (
                <div className="flex flex-col items-center justify-center text-center gap-2.5 p-6">
                  <span
                    className="inline-flex h-12 w-12 items-center justify-center rounded-2xl"
                    style={{
                      backgroundColor: 'var(--primary-container)',
                      color: 'var(--on-primary-container)',
                    }}
                  >
                    <ImagePlus className="h-6 w-6" aria-hidden="true" />
                  </span>
                  <p className="text-sm font-medium">
                    {compressing ? 'Optimizing…' : 'Add photo'}
                  </p>
                  {photoError && (
                    <p role="alert" className="text-xs" style={{ color: 'var(--error)' }}>
                      {photoError}
                    </p>
                  )}
                </div>
              )}
            </label>
          </div>

          {/* BENTO 2: Interactive Location Map + Floating Locate & Editable Address */}
          <section
            aria-label="Issue location"
            className="relative rounded-[28px] overflow-hidden min-h-[260px] lg:min-h-0 lg:h-full"
            style={{ backgroundColor: 'var(--surface-low)' }}
          >
            <div className="absolute inset-0">
              <LocationPickerMap lat={lat} lng={lng} onPick={(a, b) => updateLocation(a, b)} />
            </div>

            {/* Top Floating Hint & Locate Button */}
            <div className="absolute top-3 inset-x-3 z-10 flex items-center justify-between gap-2 pointer-events-none">
              <span
                className="rounded-full px-3 py-1.5 text-xs font-medium backdrop-blur-md truncate"
                style={{
                  backgroundColor: 'color-mix(in srgb, var(--surface) 88%, transparent)',
                  color: locationNotice ? 'var(--error)' : 'var(--on-surface-variant)',
                }}
              >
                {locationNotice || 'Tap map to pin'}
              </span>

              <button
                type="button"
                onClick={detectCurrentLocation}
                disabled={locating}
                className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold backdrop-blur-md cursor-pointer transition-opacity hover:opacity-95"
                style={{
                  backgroundColor: 'var(--primary-container)',
                  color: 'var(--on-primary-container)',
                }}
              >
                <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
                {locating ? 'Locating…' : 'Locate'}
              </button>
            </div>

            {/* Bottom Floating Editable Address Pill (lifted clear of Google watermark) */}
            <div className="absolute bottom-7 inset-x-3 z-10">
              <label htmlFor={addressId} className="visually-hidden">
                Address
              </label>
              <div
                className="flex items-center gap-2.5 rounded-2xl px-3.5 py-2.5 backdrop-blur-md shadow-sm"
                style={{
                  backgroundColor: 'color-mix(in srgb, var(--surface) 92%, transparent)',
                }}
              >
                <MapPin className="h-4 w-4 shrink-0" style={{ color: 'var(--primary)' }} aria-hidden="true" />
                <input
                  id={addressId}
                  name="address"
                  type="text"
                  autoComplete="street-address"
                  maxLength={180}
                  value={address}
                  onChange={(e) => {
                    geocodeSeqRef.current += 1;
                    setAddress(e.target.value);
                  }}
                  placeholder="Street, area, or landmark"
                  className="w-full bg-transparent outline-none text-xs sm:text-sm font-medium"
                />
              </div>
            </div>
          </section>
        </div>

        {/* RIGHT COLUMN (5 cols): Full-Height Calm Details & Submit Tile */}
        <section
          aria-label="Report details"
          className="rounded-[28px] p-5 sm:p-6 flex flex-col gap-5 min-w-0 lg:col-span-5 lg:h-full lg:min-h-0"
          style={{ backgroundColor: 'var(--surface-low)' }}
        >
          <div className="flex items-center justify-between shrink-0">
            <h1 className="text-lg font-semibold tracking-tight">New report</h1>
          </div>

          <div className="scroll-pane flex-1 min-h-0 flex flex-col gap-3.5 pe-0.5">
            {/* Title */}
            <div className="shrink-0">
              <label htmlFor={titleId} className="visually-hidden">
                Title
              </label>
              <div className="relative">
                <input
                  ref={titleRef}
                  id={titleId}
                  name="title"
                  type="text"
                  required
                  minLength={3}
                  maxLength={100}
                  value={title}
                  aria-invalid={titleError ? 'true' : undefined}
                  aria-describedby={titleError ? `${titleId}-err` : undefined}
                  onBlur={() => setTouched((t) => ({ ...t, title: true }))}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Title"
                  className={`w-full rounded-2xl px-4 py-3 text-sm ${title.length > 0 ? 'pe-14' : ''}`}
                  style={{
                    backgroundColor: 'var(--surface-container)',
                    border: titleError ? '1.5px solid var(--error)' : '1.5px solid transparent',
                  }}
                />
                {title.length > 0 && (
                  <span
                    className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-[11px] tabular-nums"
                    style={{ color: 'var(--on-surface-variant)' }}
                  >
                    {title.length}/100
                  </span>
                )}
              </div>
              {titleError && (
                <p id={`${titleId}-err`} role="alert" className="text-xs mt-1.5" style={{ color: 'var(--error)' }}>
                  {titleError}
                </p>
              )}
            </div>

            {/* Description (expands gracefully to fill available calm space) */}
            <div className="flex-1 flex flex-col min-h-[120px]">
              <label htmlFor={descId} className="visually-hidden">
                Description
              </label>
              <div className="relative flex-1 flex flex-col">
                <textarea
                  ref={descRef}
                  id={descId}
                  name="description"
                  rows={4}
                  maxLength={500}
                  value={description}
                  aria-invalid={descError ? 'true' : undefined}
                  aria-describedby={descError ? `${descId}-err` : undefined}
                  onBlur={() => setTouched((t) => ({ ...t, description: true }))}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Description"
                  className={`w-full flex-1 rounded-2xl px-4 py-3 text-sm resize-none ${description.length > 0 ? 'pb-7' : ''}`}
                  style={{
                    backgroundColor: 'var(--surface-container)',
                    border: descError ? '1.5px solid var(--error)' : '1.5px solid transparent',
                  }}
                />
                {description.length > 0 && (
                  <span
                    className="pointer-events-none absolute right-3.5 bottom-2.5 text-[11px] tabular-nums"
                    style={{ color: 'var(--on-surface-variant)' }}
                  >
                    {description.length}/500
                  </span>
                )}
              </div>
              {descError && (
                <p id={`${descId}-err`} role="alert" className="text-xs mt-1.5" style={{ color: 'var(--error)' }}>
                  {descError}
                </p>
              )}
            </div>

            {/* Category */}
            <fieldset className="shrink-0">
              <legend className="visually-hidden">Category</legend>
              <div className="chip-row">
                {ISSUE_CATEGORIES.map((cat) => {
                  const selected = category === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategory(cat)}
                      aria-pressed={selected}
                      className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer"
                      style={{
                        backgroundColor: selected ? 'var(--primary)' : 'var(--surface-container)',
                        color: selected ? 'var(--on-primary)' : 'var(--on-surface)',
                      }}
                    >
                      {selected && <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                      <span>{cat}</span>
                    </button>
                  );
                })}
              </div>
            </fieldset>
          </div>

          {/* Pinned Bottom Action */}
          <div className="space-y-2.5 shrink-0 pt-1">
            {submitError && (
              <p
                role="alert"
                className="rounded-2xl px-3.5 py-2.5 text-xs"
                style={{ backgroundColor: 'var(--error-container)', color: 'var(--on-error-container)' }}
              >
                {submitError}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting || compressing}
              className="w-full h-11 rounded-full text-sm font-semibold transition-opacity hover:opacity-95 disabled:opacity-60 cursor-pointer"
              style={{ backgroundColor: 'var(--primary)', color: 'var(--on-primary)' }}
            >
              {submitting ? 'Submitting…' : 'Submit report'}
            </button>
          </div>
        </section>
      </form>
    </div>
  );
}
