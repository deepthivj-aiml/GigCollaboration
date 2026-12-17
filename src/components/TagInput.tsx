import React, { useState } from 'react';
import { X, Plus } from 'lucide-react';

interface TagInputProps {
  id: string;
  label: string;
  helperText: string;
  placeholder: string;
  values: string[];
  suggestions: string[];
  onChange: (next: string[]) => void;
  maxItems?: number;
}

export function TagInput({
  id,
  label,
  helperText,
  placeholder,
  values,
  suggestions,
  onChange,
  maxItems = 25,
}: TagInputProps) {
  const [draft, setDraft] = useState('');

  const addTag = (raw: string) => {
    const cleaned = raw.trim().replace(/\s+/g, ' ').slice(0, 40);
    if (!cleaned) return;
    if (values.length >= maxItems) return;
    if (values.some((item) => item.toLowerCase() === cleaned.toLowerCase())) {
      setDraft('');
      return;
    }
    onChange([...values, cleaned]);
    setDraft('');
  };

  const removeTag = (target: string) => {
    onChange(values.filter((item) => item !== target));
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      addTag(draft);
    } else if (e.key === 'Backspace' && !draft && values.length > 0) {
      onChange(values.slice(0, -1));
    }
  };

  const unusedSuggestions = suggestions.filter(
    (s) => !values.some((v) => v.toLowerCase() === s.toLowerCase()),
  );

  return (
    <div>
      <div className="flex items-baseline justify-between gap-4">
        <label htmlFor={id} className="block text-sm font-medium text-stone-900">
          {label}
        </label>
        <span className="text-xs font-mono tabular-nums text-stone-500">
          {values.length}/{maxItems}
        </span>
      </div>
      <p className="mt-1 text-xs text-stone-500">{helperText}</p>

      <div className="mt-2 flex gap-2">
        <input
          id={id}
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          maxLength={40}
          className="flex-1 rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-blue-800 focus:outline-none focus:ring-2 focus:ring-blue-800/15"
        />
        <button
          type="button"
          onClick={() => addTag(draft)}
          disabled={!draft.trim() || values.length >= maxItems}
          className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-stone-50 px-3.5 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0 transition-colors"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add
        </button>
      </div>

      {values.length > 0 && (
        <div className="mt-2.5 flex flex-wrap gap-1.5" aria-label={`Selected ${label}`}>
          {values.map((tag) => (
            <span
              key={tag}
              className="inline-flex items-center gap-1.5 rounded border border-stone-200 bg-[#FAF9F6] px-2.5 py-1 text-xs font-medium text-stone-800"
            >
              <span>{tag}</span>
              <button
                type="button"
                onClick={() => removeTag(tag)}
                aria-label={`Remove ${tag}`}
                className="text-stone-400 hover:text-stone-900 focus-visible:outline-none focus-visible:text-blue-800"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </span>
          ))}
        </div>
      )}

      {unusedSuggestions.length > 0 && values.length < maxItems && (
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-stone-500 mr-1">Suggested:</span>
          {unusedSuggestions.slice(0, 6).map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              onClick={() => addTag(suggestion)}
              className="rounded border border-dashed border-stone-300 px-2 py-0.5 text-xs text-stone-600 hover:border-stone-500 hover:text-stone-900 whitespace-nowrap shrink-0 transition-colors"
            >
              + {suggestion}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
