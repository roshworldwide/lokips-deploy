import React, { useState } from 'react';
import { MapPin, Search } from 'lucide-react';

interface LocationPickerProps {
  onSelectLocation: (location: string) => void;
  onClose: () => void;
}

const POPULAR_LOCATIONS = [
  'Bangalore, Karnataka, India',
  'Mumbai, Maharashtra, India',
  'New Delhi, India',
  'San Francisco, CA, USA',
  'New York, NY, USA',
  'London, United Kingdom',
  'Tokyo, Japan',
  'Berlin, Germany',
  'Singapore',
  'Dubai, UAE',
  'Paris, France',
  'Sydney, Australia',
  'Toronto, Canada',
  'Los Angeles, CA, USA',
  'Chicago, IL, USA'
];

export function LocationPicker({ onSelectLocation, onClose }: LocationPickerProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [filteredLocations, setFilteredLocations] = useState(POPULAR_LOCATIONS);

  const handleSearch = (query: string) => {
    setSearchQuery(query);
    
    if (query.trim() === '') {
      setFilteredLocations(POPULAR_LOCATIONS);
    } else {
      const filtered = POPULAR_LOCATIONS.filter(location =>
        location.toLowerCase().includes(query.toLowerCase())
      );
      setFilteredLocations(filtered);
    }
  };

  const handleSelectLocation = (location: string) => {
    onSelectLocation(location);
    onClose();
  };

  const handleUseCurrentLocation = () => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          // Since we don't have reverse geocoding API, use a generic label
          onSelectLocation('Current Location');
          onClose();
        },
        (error) => {
          alert('Unable to get your location. Please search manually.');
        }
      );
    } else {
      alert('Geolocation is not supported by your browser.');
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && searchQuery.trim()) {
      // Allow user to use their typed text as location
      handleSelectLocation(searchQuery.trim());
    }
  };

  return (
    <div className="location-popup">
      {/* Title */}
      <h3 className="text-lg font-semibold mb-4">Add Location</h3>

      {/* Search Input */}
      <div className="relative mb-4">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <input
          type="text"
          placeholder="Search for a location"
          value={searchQuery}
          onChange={(e) => handleSearch(e.target.value)}
          onKeyPress={handleKeyPress}
          className="location-search-input"
          autoFocus
        />
      </div>

      {/* Use Current Location */}
      <button
        onClick={handleUseCurrentLocation}
        className="location-row use-current-location w-full"
      >
        <MapPin className="w-4 h-4 pin-icon" />
        <span>Use current location</span>
      </button>

      {/* Divider */}
      <div className="flex items-center gap-2 my-3">
        <div className="flex-1 border-t border-border" />
        <span className="text-xs text-muted-foreground">Popular locations</span>
        <div className="flex-1 border-t border-border" />
      </div>

      {/* Popular Locations List */}
      <div className="space-y-1 max-h-64 overflow-y-auto">
        {filteredLocations.length > 0 ? (
          filteredLocations.map((location, index) => (
            <button
              key={index}
              onClick={() => handleSelectLocation(location)}
              className="location-row w-full"
            >
              <MapPin className="w-4 h-4 pin-icon" />
              <span>{location}</span>
            </button>
          ))
        ) : (
          <div className="text-center py-4">
            <p className="text-sm text-muted-foreground mb-2">
              No matching locations found
            </p>
            {searchQuery.trim() && (
              <button
                onClick={() => handleSelectLocation(searchQuery.trim())}
                className="text-sm text-primary hover:underline"
              >
                Use "{searchQuery.trim()}"
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
