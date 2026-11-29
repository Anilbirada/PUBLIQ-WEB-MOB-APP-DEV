import logging
from sqlalchemy import create_engine, event
from sqlalchemy.orm import declarative_base, sessionmaker, Session

from app.core.config import settings

logger = logging.getLogger(__name__)

# Base engine configuration
connect_args = {}
engine_kwargs = {"echo": settings.SQL_ECHO, "pool_pre_ping": True}
db_url = settings.DATABASE_URL
if db_url.startswith("postgres://"):
    db_url = db_url.replace("postgres://", "postgresql://", 1)

if db_url.startswith("sqlite"):
    connect_args = {"check_same_thread": False, "timeout": 30}
else:
    engine_kwargs.update({
        "pool_size": 20,
        "max_overflow": 10,
        "pool_recycle": 300,
        "pool_timeout": 30
    })

try:
    engine = create_engine(
        db_url,
        connect_args=connect_args,
        **engine_kwargs
    )
    # Test connection
    with engine.connect() as conn:
        logger.info(f"Connected to primary database: {db_url.split('@')[-1]}")
except Exception as e:
    logger.warning(f"Could not connect to primary database ({e}). Falling back to local SQLite database.")
    fallback_url = "sqlite:///./publiq.db"
    engine = create_engine(fallback_url, echo=settings.SQL_ECHO, connect_args={"check_same_thread": False, "timeout": 30})

# WAL Mode optimization for high-performance concurrent SQLite operations
@event.listens_for(engine, "connect")
def set_sqlite_pragma(dbapi_connection, connection_record):
    try:
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA journal_mode=WAL")
        cursor.execute("PRAGMA synchronous=NORMAL")
        cursor.execute("PRAGMA cache_size=10000")
        cursor.close()
    except Exception:
        pass

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
