using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CommerceCore.Api.Data.Migrations
{
    /// <summary>
    /// Adds the optional product image file name. Nullable on purpose: every
    /// existing product simply has no image. Files themselves are not stored in
    /// the database, only their generated names.
    /// </summary>
    public partial class AddProductImage : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "ImageFileName",
                table: "Products",
                type: "nvarchar(260)",
                maxLength: 260,
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "ImageFileName",
                table: "Products");
        }
    }
}
