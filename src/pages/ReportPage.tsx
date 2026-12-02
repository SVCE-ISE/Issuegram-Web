/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Camera, Crosshair, ImagePlus, LogIn, MapPin, Upload } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { createIssue } from '../lib/firestore';
import { isResolvedDarkScheme, loadGoogleMaps } from '../lib/googleMaps';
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
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);
  const markerRef = useRef<any>(null);
  const onPickRef = useRef(onPick);
  onPickRef.current = onPick;

  useEffect(() => {
    let cancelled = false;
    loadGoogleMaps()
      .then((gmaps) => {
        if (cancelled || !containerRef.current || mapRef.current) return;

        const map = new gmaps.Map(containerRef.current, {
          center: { lat, lng },
          zoom: 15,
          disableDefaultUI: true,
          clickableIcons: false,
          colorScheme: isResolvedDarkScheme() ? 'DARK' : 'LIGHT',
        });

        const marker = new gmaps.Marker({
          position: { lat, lng },
          map,
          icon: {
            path: gmaps.SymbolPath.CIRCLE,
            scale: 9,
            fillColor: '#006874',
            fillOpacity: 1,
            strokeColor: '#ffffff',
            strokeWeight: 3,
          },
        });

        map.addListener('click', (e: any) => {
          if (e.latLng) {
            onPickRef.current(e.latLng.lat(), e.latLng.lng());
          }
        });

        mapRef.current = map;
        markerRef.current = marker;
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      markerRef.current?.setMap(null);
      markerRef.current = null;
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (markerRef.current && mapRef.current) {
      markerRef.current.setPosition({ lat, lng });
      mapRef.current.panTo({ lat, lng });
    }
  }, [lat, lng]);

  return <div ref={containerRef} className="h-56 w-full" />;
}

export function ReportPage() {
  const { profile, signInWithGoogle } = useAuth();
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

  const [touched, setTouched] = useState<{ title?: boolean; description?: boolean }>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const titleRef = useRef<HTMLInputElement>(null);
  const descRef = useRef<HTMLTextAreaElement>(null);

  const updateLocation = async (nextLat: number, nextLng: number) => {
    setLat(nextLat);
    setLng(nextLng);
    const coordsLabel = `${nextLat.toFixed(5)}, ${nextLng.toFixed(5)}`;
    setAddress((prev) => prev || coordsLabel);
    const resolved = await reverseGeocode(nextLat, nextLng);
    if (resolved) setAddress(resolved);
  };

  const detectCurrentLocation = () => {
    if (!navigator.geolocation) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        await updateLocation(pos.coords.latitude, pos.coords.longitude);
        setLocating(false);
      },
      () => {
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  useEffect(() => {
    if (profile && !address) {
      detectCurrentLocation();
    }
  }, [profile]);

  const handleFileChange = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setPhotoError('Please choose an image file (JPEG, PNG, or WebP).');
      return;
    }
    setCompressing(true);
    setPhotoError(null);
    try {
      const dataUri = await compressImageToDataUri(file, 1024, 200_000);
      setPhotoDataUri(dataUri);
    } catch {
      setPhotoError('Could not read the selected photo. Please try another image.');
    } finally {
      setCompressing(false);
    }
  };

  if (!profile) {
    return (
      <div className="max-w-xl mx-auto px-4 py-14">
        <div
          className="rounded-3xl p-8 text-center space-y-4"
          style={{
            backgroundColor: 'var(--surface-low)',
            border: '1px solid var(--outline-variant)',
          }}
        >
          <span
            className="inline-flex h-12 w-12 items-center justify-center rounded-2xl mx-auto"
            style={{ backgroundColor: 'var(--primary-container)', color: 'var(--on-primary-container)' }}
          >
            <Camera className="h-6 w-6" />
          </span>
          <h1 className="text-xl font-bold">Sign in to report an issue</h1>
          <p className="text-sm" style={{ color: 'var(--on-surface-variant)' }}>
            Sign in with Google to post civic reports, pin locations, and track real-time admin updates.
          </p>
          <button
            type="button"
            onClick={() => signInWithGoogle().catch(() => {})}
            className="inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold cursor-pointer"
            style={{ backgroundColor: 'var(--primary)', color: 'var(--on-primary)' }}
          >
            <LogIn className="h-4 w-4" />
            Sign in with Google
          </button>
        </div>
      </div>
    );
  }

  const titleTrimmed = title.trim();
  const effectiveDesc = description.trim() || titleTrimmed;
  const titleError =
    touched.title && (titleTrimmed.length < 3 || titleTrimmed.length > 100)
      ? 'Title must be between 3 and 100 characters.'
      : null;
  const descError =
    touched.description && effectiveDesc.length < 5
      ? 'Please add a short description (at least 5 characters).'
      : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched({ title: true, description: true });
    setSubmitError(null);

    if (!photoDataUri) {
      setPhotoError('Please attach a photo of the civic issue.');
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
      setSubmitError(err instanceof Error ? err.message : 'Failed to post issue. Please try again.');
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div>
        <p
          className="text-xs font-semibold uppercase tracking-widest"
          style={{ color: 'var(--primary)' }}
        >
          New Report
        </p>
        <h1 className="text-2xl font-bold tracking-tight mt-0.5">Report a Civic Issue</h1>
      </div>

      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        {/* Photo Upload / Camera Capture */}
        <div>
          <label htmlFor={photoId} className="block text-sm font-medium mb-1.5">
            Photo <span aria-hidden="true">*</span>
          </label>
          <input
            id={photoId}
            name="photo"
            type="file"
            accept="image/*"
            capture="environment"
            className="visually-hidden"
            onChange={(e) => handleFileChange(e.target.files?.[0])}
          />
          <label
            htmlFor={photoId}
            className="block rounded-3xl overflow-hidden cursor-pointer transition-opacity hover:opacity-95"
            style={{
              backgroundColor: 'var(--surface-low)',
              border: `1.5px dashed ${photoError ? 'var(--error)' : 'var(--outline-variant)'}`,
            }}
          >
            {photoDataUri ? (
              <div className="relative aspect-[16/10]">
                <img
                  src={photoDataUri}
                  alt="Selected issue preview"
                  className="h-full w-full object-cover"
                />
                <span className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-full bg-black/65 text-white px-3 py-1.5 text-xs font-medium backdrop-blur-sm">
                  <Upload className="h-3.5 w-3.5" />
                  Change photo
                </span>
              </div>
            ) : (
              <div className="py-12 px-6 flex flex-col items-center justify-center text-center gap-2">
                <span
                  className="inline-flex h-12 w-12 items-center justify-center rounded-2xl"
                  style={{
                    backgroundColor: 'var(--primary-container)',
                    color: 'var(--on-primary-container)',
                  }}
                >
                  <ImagePlus className="h-6 w-6" />
                </span>
                <p className="text-sm font-semibold">
                  {compressing ? 'Optimizing photo…' : 'Take a photo or choose from device'}
                </p>
                <p className="text-xs" style={{ color: 'var(--on-surface-variant)' }}>
                  Automatically compressed for fast cross-device sync
                </p>
              </div>
            )}
          </label>
          {photoError && (
            <p role="alert" className="text-xs mt-1.5" style={{ color: 'var(--error)' }}>
              {photoError}
            </p>
          )}
        </div>

        {/* Title */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label htmlFor={titleId} className="text-sm font-medium">
              Title <span aria-hidden="true">*</span>
            </label>
            <span className="text-xs" style={{ color: 'var(--on-surface-variant)' }}>
              {title.length} / 100
            </span>
          </div>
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
            placeholder="e.g., Broken streetlight near main junction"
            className="w-full rounded-2xl px-4 py-3 outline-none"
            style={{
              backgroundColor: 'var(--surface-low)',
              border: `1px solid ${titleError ? 'var(--error)' : 'var(--outline-variant)'}`,
            }}
          />
          {titleError && (
            <p id={`${titleId}-err`} role="alert" className="text-xs mt-1.5" style={{ color: 'var(--error)' }}>
              {titleError}
            </p>
          )}
        </div>

        {/* Description */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label htmlFor={descId} className="text-sm font-medium">
              Description
            </label>
            <span className="text-xs" style={{ color: 'var(--on-surface-variant)' }}>
              {description.length} / 500
            </span>
          </div>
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
            placeholder="Describe the issue and any helpful landmarks…"
            className="w-full rounded-2xl px-4 py-3 outline-none resize-y"
            style={{
              backgroundColor: 'var(--surface-low)',
              border: `1px solid ${descError ? 'var(--error)' : 'var(--outline-variant)'}`,
            }}
          />
          {descError && (
            <p id={`${descId}-err`} role="alert" className="text-xs mt-1.5" style={{ color: 'var(--error)' }}>
              {descError}
            </p>
          )}
        </div>

        {/* Category Fieldset */}
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Category</legend>
          <div className="flex flex-wrap gap-2">
            {ISSUE_CATEGORIES.map((cat) => {
              const selected = category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  aria-pressed={selected}
                  className="rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer"
                  style={{
                    backgroundColor: selected ? 'var(--primary-container)' : 'var(--surface-container)',
                    color: selected ? 'var(--on-primary-container)' : 'var(--on-surface-variant)',
                    border: `1px solid ${selected ? 'var(--primary)' : 'transparent'}`,
                  }}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        </fieldset>

        {/* Location Map Picker */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium">Location (tap map to move pin)</span>
            <button
              type="button"
              onClick={detectCurrentLocation}
              disabled={locating}
              className="inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer"
              style={{ color: 'var(--primary)' }}
            >
              <Crosshair className="h-3.5 w-3.5" />
              {locating ? 'Locating…' : 'Use my location'}
            </button>
          </div>

          <div
            className="rounded-3xl overflow-hidden"
            style={{ border: '1px solid var(--outline-variant)' }}
          >
            <LocationPickerMap lat={lat} lng={lng} onPick={(a, b) => updateLocation(a, b)} />
          </div>

          <div>
            <label htmlFor={addressId} className="block text-xs font-medium mb-1" style={{ color: 'var(--on-surface-variant)' }}>
              Address
            </label>
            <div
              className="flex items-center gap-2.5 rounded-2xl px-3.5 py-2.5"
              style={{
                backgroundColor: 'var(--surface-low)',
                border: '1px solid var(--outline-variant)',
              }}
            >
              <MapPin className="h-4 w-4 shrink-0" style={{ color: 'var(--primary)' }} />
              <input
                id={addressId}
                name="address"
                type="text"
                autoComplete="street-address"
                maxLength={180}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Street name, area, landmark"
                className="w-full bg-transparent outline-none text-sm"
              />
            </div>
          </div>
        </div>

        {submitError && (
          <p
            role="alert"
            className="rounded-2xl px-4 py-3 text-sm"
            style={{ backgroundColor: 'var(--error-container)', color: 'var(--on-error-container)' }}
          >
            {submitError}
          </p>
        )}

        <button
          type="submit"
          disabled={submitting || compressing}
          className="w-full h-12 rounded-2xl text-sm font-semibold transition-opacity disabled:opacity-60 cursor-pointer"
          style={{ backgroundColor: 'var(--primary)', color: 'var(--on-primary)' }}
        >
          {submitting ? 'Submitting report…' : 'Submit Report'}
        </button>
      </form>
    </div>
  );
}
