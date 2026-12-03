
INSERT INTO users (email, username, passwordHash) VALUES
    ('alice@example.com', 'alice', 'placeholder-hash-alice'),
    ('bob@example.com',   'bob',   'placeholder-hash-bob'),
    ('carol@example.com', 'carol', 'placeholder-hash-carol');

INSERT INTO locations (locationName, city, region, country, latitude, longitude) VALUES
    ('30th Street Station',     'Philadelphia', 'PA', 'USA', 39.955615, -75.181961),
    ('Penn Station',            'New York',     'NY', 'USA', 40.750568, -73.993519),
    ('Union Station',           'Washington',   'DC', 'USA', 38.897600, -77.006300),
    ('Logan International Airport', 'Boston',   'MA', 'USA', 42.365600, -71.009600),
    ('Central Park',            'New York',     'NY', 'USA', 40.785091, -73.968285);

INSERT INTO trips (tripName, startLocationId, endLocationId, startDateTime, endDateTime, createdByUser) VALUES
    ('NYC Weekend',      1, 2, '2026-12-04 08:00', '2026-12-06 20:00', 1),
    ('DC Museum Trip',   1, 3, '2027-01-15 09:00', '2027-01-17 18:00', 2),
    ('Boston Spring Break', 1, 4, '2027-03-20 07:00', '2027-03-27 21:00', 1);


INSERT INTO tripMembers (tripId, userId, budget) VALUES
    (1, 1, 100.00),
    (1, 2, 200.00),
    (2, 2, 300.00),
    (2, 1, 400.00),
    (3, 1, 500.00),
    (3, 3, 600.00);

INSERT INTO activities (tripId, createdByUser, locationId, activityName, category, activityDate, startTime, durationMinutes, cost) VALUES
    (1, 1, 5, 'Walk through Central Park', 'Sightseeing', '2026-12-05', '10:00', 60, 0),
    (1, 2, 2, 'Dinner near Penn Station',  'Food',        '2026-12-05', '19:00', 90,  45.00),
    (2, 2, 3, 'Smithsonian museums',       'Museum',      '2027-01-16', '10:00', 120, 0);

INSERT INTO tripNotes (tripId, userId, noteText) VALUES
    (1, 1, 'Bring a warm coat, it will be cold in the park.'),
    (1, 2, 'I booked the dinner reservation for 7pm.'),
    (2, 2, 'Most Smithsonian museums are free, no tickets needed.');


INSERT INTO airports (iataCode, airportName, city, region, country, latitude, longitude, timezone) VALUES
    ('PHL', 'Philadelphia International Airport', 'Philadelphia', 'PA', 'USA', 39.8721, -75.2411, 'America/New_York'),
    ('JFK', 'John F. Kennedy International Airport', 'New York', 'NY', 'USA', 40.6413, -73.7781, 'America/New_York'),
    ('LGA', 'LaGuardia Airport', 'New York', 'NY', 'USA', 40.7769, -73.8740, 'America/New_York'),
    ('EWR', 'Newark Liberty International Airport', 'Newark', 'NJ', 'USA', 40.6895, -74.1745, 'America/New_York'),
    ('BOS', 'Boston Logan International Airport', 'Boston', 'MA', 'USA', 42.3656, -71.0096, 'America/New_York'),
    ('DCA', 'Ronald Reagan Washington National Airport', 'Arlington', 'VA', 'USA', 38.8512, -77.0402, 'America/New_York'),
    ('IAD', 'Washington Dulles International Airport', 'Dulles', 'VA', 'USA', 38.9531, -77.4565, 'America/New_York'),
    ('BWI', 'Baltimore/Washington International Airport', 'Baltimore', 'MD', 'USA', 39.1774, -76.6684, 'America/New_York'),
    ('ATL', 'Hartsfield-Jackson Atlanta International Airport', 'Atlanta', 'GA', 'USA', 33.6407, -84.4277, 'America/New_York'),
    ('CLT', 'Charlotte Douglas International Airport', 'Charlotte', 'NC', 'USA', 35.2144, -80.9473, 'America/New_York'),
    ('DTW', 'Detroit Metropolitan Wayne County Airport', 'Detroit', 'MI', 'USA', 42.2124, -83.3534, 'America/New_York'),
    ('MIA', 'Miami International Airport', 'Miami', 'FL', 'USA', 25.7959, -80.2870, 'America/New_York'),
    ('FLL', 'Fort Lauderdale-Hollywood International Airport', 'Fort Lauderdale', 'FL', 'USA', 26.0726, -80.1527, 'America/New_York'),
    ('MCO', 'Orlando International Airport', 'Orlando', 'FL', 'USA', 28.4312, -81.3081, 'America/New_York'),
    ('ORD', 'O''Hare International Airport', 'Chicago', 'IL', 'USA', 41.9742, -87.9073, 'America/Chicago'),
    ('DFW', 'Dallas/Fort Worth International Airport', 'Dallas', 'TX', 'USA', 32.8998, -97.0403, 'America/Chicago'),
    ('MSP', 'Minneapolis-Saint Paul International Airport', 'Minneapolis', 'MN', 'USA', 44.8848, -93.2223, 'America/Chicago'),
    ('DEN', 'Denver International Airport', 'Denver', 'CO', 'USA', 39.8561, -104.6737, 'America/Denver'),
    ('SLC', 'Salt Lake City International Airport', 'Salt Lake City', 'UT', 'USA', 40.7899, -111.9791, 'America/Denver'),
    ('PHX', 'Phoenix Sky Harbor International Airport', 'Phoenix', 'AZ', 'USA', 33.4342, -112.0116, 'America/Phoenix'),
    ('LAX', 'Los Angeles International Airport', 'Los Angeles', 'CA', 'USA', 33.9416, -118.4085, 'America/Los_Angeles'),
    ('SFO', 'San Francisco International Airport', 'San Francisco', 'CA', 'USA', 37.6213, -122.3790, 'America/Los_Angeles'),
    ('SAN', 'San Diego International Airport', 'San Diego', 'CA', 'USA', 32.7338, -117.1933, 'America/Los_Angeles'),
    ('LAS', 'Harry Reid International Airport', 'Las Vegas', 'NV', 'USA', 36.0840, -115.1537, 'America/Los_Angeles'),
    ('SEA', 'Seattle-Tacoma International Airport', 'Seattle', 'WA', 'USA', 47.4502, -122.3088, 'America/Los_Angeles'),
    ('PDX', 'Portland International Airport', 'Portland', 'OR', 'USA', 45.5898, -122.5951, 'America/Los_Angeles'),
    ('YYZ', 'Toronto Pearson International Airport', 'Toronto', 'ON', 'Canada', 43.6777, -79.6248, 'America/Toronto'),
    ('MEX', 'Mexico City International Airport', 'Mexico City', 'CDMX', 'Mexico', 19.4363, -99.0721, 'America/Mexico_City'),
    ('CUN', 'Cancun International Airport', 'Cancun', 'Quintana Roo', 'Mexico', 21.0365, -86.8771, 'America/Cancun'),
    ('LHR', 'London Heathrow Airport', 'London', 'England', 'United Kingdom', 51.4700, -0.4543, 'Europe/London'),
    ('DUB', 'Dublin Airport', 'Dublin', 'Leinster', 'Ireland', 53.4264, -6.2499, 'Europe/Dublin'),
    ('CDG', 'Paris Charles de Gaulle Airport', 'Paris', 'Ile-de-France', 'France', 49.0097, 2.5479, 'Europe/Paris'),
    ('AMS', 'Amsterdam Airport Schiphol', 'Amsterdam', 'North Holland', 'Netherlands', 52.3105, 4.7683, 'Europe/Amsterdam'),
    ('FRA', 'Frankfurt Airport', 'Frankfurt', 'Hesse', 'Germany', 50.0379, 8.5622, 'Europe/Berlin'),
    ('ZRH', 'Zurich Airport', 'Zurich', 'Zurich', 'Switzerland', 47.4647, 8.5492, 'Europe/Zurich'),
    ('MAD', 'Adolfo Suarez Madrid-Barajas Airport', 'Madrid', 'Madrid', 'Spain', 40.4983, -3.5676, 'Europe/Madrid'),
    ('BCN', 'Barcelona-El Prat Airport', 'Barcelona', 'Catalonia', 'Spain', 41.2974, 2.0833, 'Europe/Madrid'),
    ('FCO', 'Rome Fiumicino Leonardo da Vinci Airport', 'Rome', 'Lazio', 'Italy', 41.8003, 12.2389, 'Europe/Rome');