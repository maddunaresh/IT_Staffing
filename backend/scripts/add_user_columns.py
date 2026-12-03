from sqlalchemy import text

from app.db.session import engine

NEW_COLUMNS = {
    "first_name": "NVARCHAR(75) NULL",
    "last_name": "NVARCHAR(75) NULL",
    "phone_number": "NVARCHAR(30) NULL",
}


def main():
    with engine.begin() as connection:
        for name, definition in NEW_COLUMNS.items():
            exists = connection.execute(
                text("SELECT COL_LENGTH('dbo.Users', :name)"),
                {"name": name},
            ).scalar()

            if exists is None:
                connection.execute(text(f"ALTER TABLE dbo.Users ADD {name} {definition}"))
                print(f"Added column {name}")
            else:
                print(f"Column {name} already exists")

    print("Users table is ready.")


if __name__ == "__main__":
    main()