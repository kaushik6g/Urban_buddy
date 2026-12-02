import { useEffect, useRef, useState } from 'react';
import { complaintApi, userApi } from '../../api/services';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import { Input, TextArea } from '../../components/ui/Input';

const categories = ['Pothole', 'Garbage', 'Streetlight', 'Water Leakage', 'Road Damage', 'Other'];

const ReportIssuePage = () => {
  const [community, setCommunity] = useState<{ id: string; name: string } | null>(null);
  const [communityMessage, setCommunityMessage] = useState('Loading your community…');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    userApi.profile().then(({ data }) => {
      if (!active) return;
      setCommunity(data.data.user.community);
      setCommunityMessage('Join a community in Profile to submit a report.');
    }).catch(() => { if (active) setCommunityMessage('Could not load your community.'); });
    return () => { active = false; };
  }, [attempt]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState(categories[0]);
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [address, setAddress] = useState('');
  const [gps, setGps] = useState<{ latitude?: number; longitude?: number }>({});
  const [images, setImages] = useState<File[]>([]);
  const submitting = useRef(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const replaceImages = (fileList: FileList | null) => {
    setImages(Array.from(fileList || []).slice(0, 8));
  };

  const appendImages = (fileList: FileList | null) => {
    const additions = Array.from(fileList || []);
    if (!additions.length) return;
    setImages((prev) => [...prev, ...additions].slice(0, 8));
  };

  const pickCurrentLocation = () => {
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setGps({ latitude: position.coords.latitude, longitude: position.coords.longitude });
        setLatitude(String(Number(position.coords.latitude.toFixed(5))));
        setLongitude(String(Number(position.coords.longitude.toFixed(5))));
      },
      () => {
        setError('Location access denied. Please enter location manually.');
      }
    );
  };

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!community || submitting.current) return;
    submitting.current = true;
    setError('');
    const form = event.currentTarget as HTMLFormElement;
    setLoading(true);

    try {
      const formData = new FormData();
      formData.append('communityId', community.id);
      formData.append('title', title);
      formData.append('description', description);
      formData.append('category', category);
      formData.append('latitude', String(gps.latitude ?? latitude));
      formData.append('longitude', String(gps.longitude ?? longitude));
      formData.append('address', address);
      images.forEach((file) => formData.append('images', file));

      // Include multipart headers and text so a valid selection fits the host limit.
      const bytes = (await new Response(formData).blob()).size;
      if (bytes > 4_000_000) {
        setError('This report exceeds 4 MB in total. Remove a photo or choose smaller images.');
        return;
      }
      const response = await complaintApi.create(formData);
      window.dispatchEvent(new Event('complaint-created'));
      form.reset();
      setCategory(categories[0]);
      setGps({});
      setLatitude('');
      setLongitude('');
      window.alert(response.data.message || 'Complaint submitted.');
      setTitle('');
      setDescription('');
      setAddress('');
      setImages([]);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Submission failed');
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  };

  return (
    <Card>
      <h2 className="text-3xl font-semibold tracking-tight text-ink">Report an issue</h2>
      <p className="mt-1 text-sm text-muted">{community ? `Submitting to ${community.name}` : communityMessage}</p>

      {!community && <Button variant="ghost" onClick={() => setAttempt(n => n + 1)}>Refresh community</Button>}
      <form className="mt-6 space-y-4" onSubmit={onSubmit}>
        <label className="field-label">
          Issue title
          <Input value={title} onChange={(e) => setTitle(e.target.value)} required />
        </label>
        <label className="field-label">
          Description
          <TextArea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            required
          />
        </label>

        <div className="grid gap-4 md:grid-cols-2">
          <label className="field-label">
            Category
            <select
            className="w-full rounded-md border border-line bg-white px-3 py-2.5 text-sm outline-none transition focus:border-leaf"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            {categories.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
            </select>
          </label>

          <label className="field-label">
            Address (optional)
            <Input value={address} onChange={(e) => setAddress(e.target.value)} />
          </label>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <label className="field-label">
            Latitude
            <Input
              value={latitude}
              onChange={(e) => { setLatitude(e.target.value); setGps(previous => ({ ...previous, latitude: undefined })); }}
              required
              type="number"
              step="any"
            />
          </label>
          <label className="field-label">
            Longitude
            <Input
              value={longitude}
              onChange={(e) => { setLongitude(e.target.value); setGps(previous => ({ ...previous, longitude: undefined })); }}
              required
              type="number"
              step="any"
            />
          </label>
        </div>

        <div className="flex flex-wrap gap-3">
          <Button onClick={pickCurrentLocation} type="button" variant="ghost">
            Use Current Location
          </Button>

          <label className="focus-within:outline-2 inline-flex cursor-pointer items-center justify-center rounded-md border border-line bg-white px-4 py-2.5 text-sm font-semibold text-ink hover:bg-slate-100">
            Take Photo
            <input
              className="sr-only"
              type="file"
              accept=".jpg,.jpeg,.png,image/jpeg,image/png"
              capture="environment"
              onChange={(e) => appendImages(e.target.files)}
            />
          </label>

          <div className="min-w-0 max-w-full">
            <label className="field-label">
              Upload photos
              <Input
                type="file"
                accept=".jpg,.jpeg,.png,image/jpeg,image/png"
                multiple
                onChange={(e) => replaceImages(e.target.files)}
              />
            </label>
            <p className="mt-1 text-xs text-muted">Allowed formats: JPG, JPEG, PNG (up to 8 photos, 4 MB total including report text)</p>
            {!!images.length && (
              <p className="mt-1 text-xs font-medium text-leaf">{images.length} photo(s) selected</p>
            )}
          </div>
        </div>

        {!!images.length && (
          <div className="rounded-md border border-line bg-paper p-3">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">Selected Photos</p>
              <button
                className="text-xs font-semibold text-rose-600 hover:text-rose-500"
                onClick={() => setImages([])}
                type="button"
              >
                Clear
              </button>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {images.map((file, index) => (
                <p className="truncate rounded-md border border-line bg-white px-2 py-1 text-xs text-muted" key={`${file.name}-${index}`}>
                  {index + 1}. {file.name}
                </p>
              ))}
            </div>
          </div>
        )}

        {error && <p className="text-sm text-rose-600">{error}</p>}

        <Button className="min-w-44" disabled={loading || !community} type="submit">
          {loading ? 'Submitting...' : 'Submit Complaint'}
        </Button>
      </form>
    </Card>
  );
};

export default ReportIssuePage;
