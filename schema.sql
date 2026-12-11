DROP TABLE IF EXISTS activityMembers CASCADE;
DROP TABLE IF EXISTS categoryBudgets CASCADE;
DROP TABLE IF EXISTS departureCache CASCADE;
DROP TABLE IF EXISTS apiUsage CASCADE;
DROP TABLE IF EXISTS travelPlanMembers CASCADE;
DROP TABLE IF EXISTS travelPlans CASCADE;
DROP TABLE IF EXISTS airports CASCADE;
DROP TABLE IF EXISTS sessions CASCADE;
DROP TABLE IF EXISTS tripNotes CASCADE;
DROP TABLE IF EXISTS activities CASCADE;
DROP TABLE IF EXISTS tripMembers CASCADE;
DROP TABLE IF EXISTS trips CASCADE;
DROP TABLE IF EXISTS locations CASCADE;
DROP TABLE IF EXISTS users CASCADE;
CREATE TABLE users (
    userId BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    email VARCHAR(255) NOT NULL UNIQUE,
    username VARCHAR(50) NOT NULL UNIQUE,
    passwordHash TEXT NOT NULL,
    createdOn TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE sessions (
    token TEXT PRIMARY KEY,
    userId BIGINT NOT NULL REFERENCES users(userId) ON DELETE CASCADE,
    createdAt TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE locations (
    locationId BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    locationName VARCHAR(255) NOT NULL,
    city VARCHAR(100),
    region VARCHAR(100),
    country VARCHAR(100),
    latitude NUMERIC(9, 6),
    longitude NUMERIC(9, 6),
    UNIQUE (locationName, city, country),
    CONSTRAINT validLatitude CHECK (
        latitude BETWEEN -90 AND 90
    ),
    CONSTRAINT validLongitude CHECK (
        longitude BETWEEN -180 AND 180
    )
);
CREATE TABLE trips (
    tripId BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    tripName VARCHAR(255) NOT NULL,
    startLocationId BIGINT NOT NULL,
    endLocationId BIGINT NOT NULL,
    startDateTime TIMESTAMP,
    endDateTime TIMESTAMP,
    createdByUser BIGINT NOT NULL,
    createdAt TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (startLocationId) REFERENCES locations(locationId),
    FOREIGN KEY (endLocationId) REFERENCES locations(locationId),
    FOREIGN KEY (createdByUser) REFERENCES users(userId),
    CONSTRAINT validDate CHECK (endDateTime >= startDateTime)
);
CREATE TABLE tripMembers (
    tripId BIGINT NOT NULL,
    userId BIGINT NOT NULL,
    budget NUMERIC(10, 2),
    joinedOn TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (tripId, userId),
    FOREIGN KEY (tripId) REFERENCES trips(tripId) ON DELETE CASCADE,
    FOREIGN KEY (userId) REFERENCES users(userId) ON DELETE CASCADE,
    CONSTRAINT nonNegativeBudget CHECK (budget >= 0)
);
CREATE TABLE activities (
    activityId BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    tripId BIGINT NOT NULL,
    createdByUser BIGINT NOT NULL,
    locationId BIGINT,
    activityName VARCHAR(255) NOT NULL,
    category VARCHAR(30),
    activityDate DATE,
    startTime TIME,
    durationMinutes INT NOT NULL DEFAULT 30,
    cost NUMERIC(10, 2) NOT NULL DEFAULT 0,
    -- things that count towards spending but arent a dated activity
    isItem BOOLEAN NOT NULL DEFAULT false,
    createdAt TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (tripId, createdByUser) REFERENCES tripMembers(tripId, userId) ON DELETE CASCADE,
    FOREIGN KEY (locationId) REFERENCES locations(locationId) ON DELETE
    SET NULL,
        CONSTRAINT nonNegativeCost CHECK (cost >= 0),
        CONSTRAINT positiveDuration CHECK (durationMinutes > 0)
);
-- Junction object between trip members and a activity.
CREATE TABLE activityMembers (
    activityId BIGINT NOT NULL REFERENCES activities(activityId) ON DELETE CASCADE,
    tripId BIGINT NOT NULL,
    userId BIGINT NOT NULL,
    PRIMARY KEY (activityId, userId),
    FOREIGN KEY (tripId, userId) REFERENCES tripMembers(tripId, userId) ON DELETE CASCADE
);
CREATE TABLE tripNotes (
    noteId BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    tripId BIGINT NOT NULL,
    userId BIGINT NOT NULL,
    noteText TEXT NOT NULL,
    createdAt TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (tripId, userId) REFERENCES tripMembers(tripId, userId) ON DELETE CASCADE
);
<<<<<<< HEAD
-- Each trip member's budget for a category (food, sights, etc.)
CREATE TABLE categoryBudgets (
    budgetId BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    tripId BIGINT NOT NULL,
    userId BIGINT NOT NULL,
    category VARCHAR(30) NOT NULL,
    amount NUMERIC(10, 2) NOT NULL,
    FOREIGN KEY (tripId, userId) REFERENCES tripMembers(tripId, userId) ON DELETE CASCADE,
    CONSTRAINT nonNegativeCategoryBudget CHECK (amount >= 0)
);
-- One budget per category per member, allows for easier sorting by category.
CREATE UNIQUE INDEX oneBudgetPerCategory ON categoryBudgets (tripId, userId, lower(category));
-- Larger airports people can pick from on the Travel page.
-- iataCode is the 3 letter code the flight API uses (PHL, JFK, ...).
=======

>>>>>>> ffabcc2530ede46c2ec63078533c879329b79ee5
CREATE TABLE airports (
    iataCode CHAR(3) PRIMARY KEY,
    airportName VARCHAR(255) NOT NULL,
    city VARCHAR(100) NOT NULL,
    region VARCHAR(100),
    country VARCHAR(100) NOT NULL,
    latitude NUMERIC(9, 6) NOT NULL,
    longitude NUMERIC(9, 6) NOT NULL,
    timezone VARCHAR(50) NOT NULL,
    CONSTRAINT validAirportLatitude CHECK (
        latitude BETWEEN -90 AND 90
    ),
    CONSTRAINT validAirportLongitude CHECK (
        longitude BETWEEN -180 AND 180
    )
);

CREATE TABLE travelPlans (
    travelPlanId BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    tripId BIGINT NOT NULL,
    createdByUser BIGINT NOT NULL,
    mode VARCHAR(20) NOT NULL DEFAULT 'plane',
    carrier VARCHAR(100) NOT NULL,
    flightNumber VARCHAR(10) NOT NULL,
    fromAirport CHAR(3) NOT NULL REFERENCES airports(iataCode),
    toAirport CHAR(3) NOT NULL REFERENCES airports(iataCode),
    departsAt TIMESTAMP NOT NULL,
    arrivesAt TIMESTAMP NOT NULL,
    durationMinutes INT,
    totalPrice NUMERIC(10, 2) NOT NULL DEFAULT 0,
    createdAt TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (travelPlanId, tripId),
    FOREIGN KEY (tripId, createdByUser) REFERENCES tripMembers(tripId, userId) ON DELETE CASCADE,
    CONSTRAINT nonNegativeTotalPrice CHECK (totalPrice >= 0),
    CONSTRAINT positiveFlightDuration CHECK (durationMinutes IS NULL OR durationMinutes > 0)
);

CREATE TABLE travelPlanMembers (
    travelPlanId BIGINT NOT NULL,
    tripId BIGINT NOT NULL,
    userId BIGINT NOT NULL,
    PRIMARY KEY (travelPlanId, userId),
    FOREIGN KEY (travelPlanId, tripId) REFERENCES travelPlans(travelPlanId, tripId) ON DELETE CASCADE,
    FOREIGN KEY (tripId, userId) REFERENCES tripMembers(tripId, userId) ON DELETE CASCADE
);

CREATE TABLE departureCache (
    iataCode CHAR(3) NOT NULL REFERENCES airports(iataCode),
    flightDate DATE NOT NULL,
    rows JSONB NOT NULL DEFAULT '[]',
    nextOffset INT NOT NULL DEFAULT 0,
    totalRows INT,
    complete BOOLEAN NOT NULL DEFAULT false,
    completedAt TIMESTAMPTZ,
    fetchedAt TIMESTAMPTZ NOT NULL DEFAULT now(),
    errorStatus INT,
    errorMessage TEXT,
    errorAt TIMESTAMPTZ,
    PRIMARY KEY (iataCode, flightDate)
);

CREATE TABLE apiUsage (
    month CHAR(7) PRIMARY KEY,
    requests INT NOT NULL DEFAULT 0,
    lastRequestAt TIMESTAMPTZ
);